import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Character } from '../engine/character';
import { HEAD_HEIGHT, HIP_HEIGHT } from '../engine/character';
import type { HeldProp } from '../engine/vocab';
import { clamp } from '../motion/math';
import { lookFor, type Look } from './looks';
import { seatCheat } from './room';
import { flat, hash01, INK, mesh, outlined, OUTLINE_SHELL, toon } from './materials';
import { computeFace, computePose, type EyeShape, type MouthShape } from './pose';

/** 머리 반지름과 찌그러뜨림 (가로로 살짝 넓다) */
const R = 0.3;
const SKULL = new THREE.Vector3(1.06, 0.96, 1);
/** 골반 기준 머리 높이 */
const NECK = HEAD_HEIGHT - HIP_HEIGHT;
const SHOULDER_Y = 0.24;
const SHOULDER_X = 0.18;
const HAND_Y = -0.19;
const Z = new THREE.Vector3(0, 0, 1);

/** 납작한 조각용 공 (크기는 scale로) */
const BLOB = new THREE.SphereGeometry(1, 16, 12);

/** 색을 밝게(k>1) 또는 어둡게(k<1) */
function shade(hex: string, k: number): string {
	return `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;
}

/** 머리 표면 위의 점과 법선 (u, v는 머리 중심 기준 x, y) */
function onFace(u: number, v: number, lift = 0): { p: THREE.Vector3; n: THREE.Vector3 } {
	const a = R * SKULL.x;
	const b = R * SKULL.y;
	const c = R * SKULL.z;
	const z = c * Math.sqrt(Math.max(0, 1 - (u / a) ** 2 - (v / b) ** 2));
	const n = new THREE.Vector3(u / (a * a), v / (b * b), z / (c * c)).normalize();
	return { p: new THREE.Vector3(u, v, z).addScaledVector(n, lift), n };
}

function stick(obj: THREE.Object3D, u: number, v: number, lift = 0.002, spin = 0) {
	const { p, n } = onFace(u, v, lift);
	obj.position.copy(p);
	obj.quaternion.setFromUnitVectors(Z, n);
	if (spin) obj.rotateZ(spin);
}

/**
 * Blender로 만든 모델이 있는 외형. 관절 이름과 위치가 이 파일의 리그와 같다
 * (root → body → pelvis → head, arm0/arm1, leg0/leg1). 얼굴은 여기서 그린다.
 */
const MODEL_URLS: Record<string, string> = {};
const modelCache = new Map<string, Promise<THREE.Object3D>>();
function loadModel(key: string): Promise<THREE.Object3D> | null {
	const url = MODEL_URLS[key];
	if (!url) return null;
	if (!modelCache.has(key)) modelCache.set(key, new GLTFLoader().loadAsync(url).then((g) => g.scene));
	return modelCache.get(key)!;
}
const JOINTS = new Set(['root', 'body', 'pelvis', 'head', 'arm0', 'arm1', 'leg0', 'leg1', 'hand']);

const INK_MAT = new THREE.MeshBasicMaterial({ color: '#2b1f24' });
const BROW_MAT = new THREE.MeshBasicMaterial({ color: '#4a2a1c' });

/** 갈색 홍채: 위는 짙고 아래로 갈수록 밝아진다. 큰 하이라이트 하나, 작은 것 둘 */
let eyeMat: THREE.MeshBasicMaterial | null = null;
function eyeMaterial(): THREE.MeshBasicMaterial {
	if (eyeMat) return eyeMat;
	const W = 160;
	const H = 160;
	const c = document.createElement('canvas');
	c.width = W;
	c.height = H;
	const g = c.getContext('2d')!;
	const ellipse = (x: number, y: number, rx: number, ry: number) => {
		g.beginPath();
		g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
	};
	// 흰자: 양옆으로만 살짝 보인다
	ellipse(W / 2, H * 0.53, W / 2 - 3, H * 0.43);
	g.fillStyle = '#fffaf6';
	g.fill();
	// 홍채
	const ix = W / 2;
	const iy = H / 2;
	const irx = W * 0.36;
	const iry = H / 2 - 3;
	const grad = g.createLinearGradient(0, 0, 0, H);
	grad.addColorStop(0, '#26140d');
	grad.addColorStop(0.35, '#4a2818');
	grad.addColorStop(0.75, '#9a5c34');
	grad.addColorStop(1, '#c98c52');
	ellipse(ix, iy, irx, iry);
	g.fillStyle = grad;
	g.fill();
	// 동공
	ellipse(ix, H * 0.48, irx * 0.6, iry * 0.48);
	g.fillStyle = 'rgba(14,6,4,0.9)';
	g.fill();
	// 아래쪽 은은한 빛
	ellipse(ix, H * 0.8, irx * 0.62, H * 0.11);
	g.fillStyle = 'rgba(255,214,160,0.28)';
	g.fill();
	// 테두리
	ellipse(ix, iy, irx - 2, iry - 2);
	g.lineWidth = 5;
	g.strokeStyle = '#140a07';
	g.stroke();
	// 하이라이트
	g.fillStyle = '#ffffff';
	ellipse(ix + irx * 0.32, H * 0.3, irx * 0.42, H * 0.15);
	g.fill();
	ellipse(ix - irx * 0.38, H * 0.68, irx * 0.16, H * 0.06);
	g.fill();
	ellipse(ix - irx * 0.12, H * 0.2, irx * 0.1, H * 0.038);
	g.fill();
	const tex = new THREE.CanvasTexture(c);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.anisotropy = 4;
	eyeMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.3, depthWrite: false });
	return eyeMat;
}
const MOUTH = new THREE.MeshBasicMaterial({ color: '#9b3b45', side: THREE.DoubleSide });
const GEO = {
	/** 시안처럼 크고 반짝이는 눈 (홍채 그림 한 장) */
	eye: new THREE.PlaneGeometry(0.124, 0.134),
	/** 윗눈꺼풀 선 */
	lid: new THREE.TorusGeometry(0.063, 0.0068, 6, 20, Math.PI * 0.66),
	lidThick: new THREE.TorusGeometry(0.063, 0.0098, 6, 20, Math.PI * 0.72),
	lash: new THREE.CapsuleGeometry(0.0075, 0.022, 2, 6),
	arc: new THREE.TorusGeometry(0.038, 0.011, 6, 16, Math.PI),
	line: new THREE.BoxGeometry(0.075, 0.014, 0.01),
	brow: new THREE.CapsuleGeometry(0.0075, 0.05, 2, 6),
	mouthArc: new THREE.TorusGeometry(0.03, 0.009, 6, 14, Math.PI),
	mouthO: new THREE.CircleGeometry(0.024, 16),
	mouthD: new THREE.CircleGeometry(0.036, 16, Math.PI, Math.PI),
	blush: new THREE.CircleGeometry(0.038, 16),
};

interface Eye {
	root: THREE.Group;
	open: THREE.Group;
	happy: THREE.Mesh;
	line: THREE.Mesh;
	brow: THREE.Mesh;
	side: number;
}

/** 얼굴 배치: 눈은 크고 얼굴 아래쪽에, 입은 작게 그 아래에 (아기 얼굴 비율) */
const FACE = {
	eyeU: 0.124,
	eyeV: -0.045,
	eyeScale: 1.22,
	browV: 0.066,
	mouthV: -0.135,
	blushU: 0.198,
	blushV: -0.128,
};

/** 얼굴 높이 어림값 (고개 들기 계산용) */
const HEAD_LIFT = 1.0;

export class ChibiRig {
	readonly id: string;
	readonly root = new THREE.Group();
	readonly shadow: THREE.Mesh;
	private readonly body = new THREE.Group();
	private readonly pelvis = new THREE.Group();
	private readonly head = new THREE.Group();
	private readonly arms: THREE.Group[] = [];
	private readonly legs: THREE.Group[] = [];
	private readonly eyes: Eye[] = [];
	private readonly mouth: Record<MouthShape, THREE.Object3D>;
	private readonly blushes: THREE.Mesh[] = [];
	private readonly blushMat: THREE.MeshBasicMaterial;
	private readonly hand = new THREE.Group();
	private readonly props: Record<Exclude<HeldProp, null>, THREE.Object3D>;
	private readonly seed: number;
	private readonly procedural: THREE.Object3D[] = [];
	private disposed = false;
	private prevHeadYaw = 0;
	private turnBlinkUntil = 0;

	constructor(readonly ch: Character) {
		this.id = ch.id;
		this.seed = hash01(ch.id);
		const look = lookFor(ch.lookKey);
		this.root.name = `chibi:${ch.id}`;
		this.root.add(this.body);
		this.body.add(this.pelvis);
		this.pelvis.position.y = HIP_HEIGHT;
		this.pelvis.add(this.head);
		this.head.position.y = NECK;

		this.shadow = mesh(
			new THREE.CircleGeometry(0.27, 20),
			new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.18, depthWrite: false }),
			false,
		);
		this.shadow.rotation.x = -Math.PI / 2;

		this.buildBody(look);
		const faceStart = this.head.children.length;
		this.buildFace(look);
		const faceEnd = this.head.children.length;
		this.buildHair(look);
		// 모델로 갈아 끼울 때 지울 몸과 머리카락 (얼굴은 남긴다)
		const keep = new Set(this.head.children.slice(faceStart, faceEnd));
		for (const g of [this.pelvis, this.head, ...this.arms, ...this.legs])
			for (const c of g.children) if (!keep.has(c) && !this.arms.includes(c as THREE.Group) && c !== this.head && c !== this.hand) this.procedural.push(c);
		this.blushMat = this.blushes[0]!.material as THREE.MeshBasicMaterial;
		this.mouth = this.buildMouth();
		this.props = this.buildProps();
		loadModel(ch.lookKey)?.then((m) => {
			if (!this.disposed) this.applyModel(m.clone(true));
		});
	}

	/** Blender 모델의 조각을 같은 이름의 관절로 옮겨 붙이고, 만들어 둔 몸과 머리카락은 뗀다 */
	private applyModel(model: THREE.Object3D) {
		for (const o of this.procedural) o.removeFromParent();
		const target: Record<string, THREE.Object3D> = {
			pelvis: this.pelvis,
			head: this.head,
			arm0: this.arms[0]!,
			arm1: this.arms[1]!,
			leg0: this.legs[0]!,
			leg1: this.legs[1]!,
		};
		const toonCache = new Map<string, THREE.Material>();
		for (const [name, dst] of Object.entries(target)) {
			const src = model.getObjectByName(name);
			if (!src) continue;
			for (const c of [...src.children]) {
				if (JOINTS.has(c.name)) continue;
				const meshes: THREE.Mesh[] = [];
				c.traverse((o) => {
					if (o instanceof THREE.Mesh) meshes.push(o);
				});
				for (const o of meshes) {
					const std = o.material as THREE.MeshStandardMaterial;
					const hex = `#${std.color.getHexString()}`;
					if (!toonCache.has(hex)) toonCache.set(hex, toon(hex));
					o.material = toonCache.get(hex)!;
					// 머리카락 그림자가 얼굴에 얼룩지지 않게 머리 조각은 그림자를 드리우지 않는다
					o.castShadow = name !== 'head';
					o.receiveShadow = name !== 'head';
					const line = new THREE.Mesh(o.geometry, OUTLINE_SHELL);
					line.name = 'outline';
					o.add(line);
				}
				dst.add(c);
			}
		}
	}

	private buildBody(look: Look) {
		const skin = toon(look.skin ?? '#ffe1cc');
		const top = toon(look.top);
		const bottom = toon(look.bottom);
		const trim = toon(look.trim ?? '#ffffff');
		const P = this.pelvis;
		const torso = outlined(new THREE.CapsuleGeometry(0.16, 0.16, 6, 16), top, 1.06);
		torso.position.y = 0.14;
		torso.scale.set(1, 1, 0.85);
		P.add(torso);
		// 몸통 앞면 위의 납작한 조각 (안에 입은 옷, 앞치마, 주머니)
		const patch = (mat: THREE.Material, x: number, y: number, sx: number, sy: number, sz = 0.02, z = 0.128, rz = 0) => {
			const m = mesh(BLOB, mat, false);
			m.position.set(x, y, z);
			m.scale.set(sx, sy, sz);
			m.rotation.z = rz;
			P.add(m);
			return m;
		};
		// 몸통 곡면을 따라 감싸는 앞판 (안에 입은 옷, 앞치마). arc는 앞쪽 각도 폭
		const wrap = (color: string, y: number, h: number, arc: number, r = 0.164, flare = 0) => {
			const g = new THREE.CylinderGeometry(r, r + flare, h, 18, 1, true, -arc / 2, arc);
			const m = mesh(g, toon(color, { side: THREE.DoubleSide }), false);
			m.position.y = y;
			m.scale.set(1, 1, 0.85);
			P.add(m);
			return m;
		};
		const stripe = (parent: THREE.Object3D, mat: THREE.Material, x: number, y: number, z: number, len: number, r = 0.008) => {
			const m = mesh(new THREE.CapsuleGeometry(r, len, 2, 6), mat, false);
			m.position.set(x, y, z);
			parent.add(m);
			return m;
		};
		const collar = (mat: THREE.Material, r = 0.1, tube = 0.026) => {
			const c = outlined(new THREE.TorusGeometry(r, tube, 8, 24), mat, 1.06);
			c.rotation.x = Math.PI / 2 - 0.15;
			c.position.set(0, 0.3, 0.005);
			P.add(c);
		};
		const outfit = look.outfit ?? 'shirt';
		switch (outfit) {
			case 'track': {
				// 앞이 열린 운동복: 안에 짙은 티, 지퍼 선, 세운 깃
				wrap(look.inner ?? '#333333', 0.15, 0.2, 0.75);
				for (const sx of [-1, 1]) stripe(P, trim, sx * 0.06, 0.15, 0.135, 0.18, 0.006);
				collar(top, 0.105, 0.03);
				break;
			}
			case 'blazer': {
				wrap(look.inner ?? '#333333', 0.18, 0.16, 0.6);
				const lapel = toon(shade(look.top, 0.86));
				for (const sx of [-1, 1]) patch(lapel, sx * 0.052, 0.2, 0.026, 0.07, 0.01, 0.136, sx * 0.4);
				wrap('#3a2a26', 0.075, 0.025, Math.PI * 2, 0.165);
				patch(toon('#e8c25a'), 0, 0.075, 0.018, 0.016, 0.008, 0.14);
				break;
			}
			case 'cardigan': {
				wrap(look.inner ?? '#ffffff', 0.15, 0.2, 0.7);
				for (const y of [0.2, 0.13, 0.06]) patch(toon('#ffffff'), -0.072, y, 0.012, 0.012, 0.008, 0.134);
				// 목걸이 끈과 사원증
				for (const sx of [-1, 1]) stripe(P, toon('#c6a6dc'), sx * 0.028, 0.215, 0.13, 0.07, 0.005).rotation.z = sx * 0.35;
				patch(toon('#ffffff'), 0.0, 0.15, 0.03, 0.038, 0.008, 0.14);
				patch(toon('#ff6f8e'), 0.0, 0.155, 0.011, 0.011, 0.005, 0.147);
				break;
			}
			case 'hoodie': {
				const hood = outlined(new THREE.TorusGeometry(0.11, 0.05, 10, 24), top, 1.05);
				hood.rotation.x = Math.PI / 2 - 0.5;
				hood.position.set(0, 0.29, -0.05);
				P.add(hood);
				patch(toon(shade(look.top, 0.9)), 0, 0.06, 0.1, 0.05, 0.02, 0.13);
				for (const sx of [-1, 1]) stripe(P, trim, sx * 0.035, 0.23, 0.13, 0.06, 0.006);
				break;
			}
			case 'apron': {
				// 셔츠 깃 + 앞치마 (가슴받이, 목끈, 주머니)
				const shirtCol = toon(shade(look.top, 1.08));
				for (const sx of [-1, 1]) patch(shirtCol, sx * 0.045, 0.29, 0.045, 0.025, 0.02, 0.09, sx * 0.5);
				wrap(look.trim ?? '#ffffff', 0.08, 0.17, 1.9, 0.166, 0.03);
				wrap(look.trim ?? '#ffffff', 0.21, 0.1, 0.95, 0.166);
				for (const sx of [-1, 1]) stripe(P, trim, sx * 0.07, 0.29, 0.08, 0.08, 0.008).rotation.z = sx * 0.35;
				patch(toon(shade(look.trim ?? '#ffffff', 0.9)), 0, 0.06, 0.06, 0.035, 0.008, 0.145);
				break;
			}
			case 'sweater': {
				collar(trim, 0.1, 0.024);
				// 물감 자국
				const dots = ['#f2c94c', '#6fa8e8', '#f07a7a', '#7cc98a'];
				dots.forEach((c, i) => {
					const a = hash01(this.ch.id, i + 7);
					patch(toon(c), -0.09 + i * 0.06, 0.05 + a * 0.16, 0.014 + a * 0.01, 0.012 + a * 0.008, 0.006, 0.137);
				});
				break;
			}
			case 'striped': {
				for (const y of [0.055, 0.115, 0.175, 0.235]) {
					wrap(look.trim ?? look.top, y, 0.023, Math.PI * 2);
				}
				collar(trim, 0.082, 0.013);
				const strap = toon('#51433c');
				for (const sx of [-1, 1]) {
					const end = stripe(P, strap, sx * 0.071, 0.206, 0.129, 0.145, 0.009);
					end.rotation.set(-0.27, 0, -sx * 0.34);
				}
				const camera = outlined(new THREE.CapsuleGeometry(0.043, 0.058, 5, 14), toon('#39333a'), 1.06);
				camera.position.set(0, 0.109, 0.15);
				camera.rotation.z = Math.PI / 2;
				camera.scale.z = 0.53;
				P.add(camera);
				const lensRim = mesh(new THREE.CylinderGeometry(0.033, 0.037, 0.023, 18), toon('#b2c8c5'), false);
				lensRim.rotation.x = Math.PI / 2;
				lensRim.position.set(0.008, 0.107, 0.174);
				P.add(lensRim);
				patch(toon('#24454e'), 0.008, 0.107, 0.026, 0.026, 0.008, 0.186);
				patch(toon('#d9f3eb'), 0.001, 0.116, 0.008, 0.005, 0.004, 0.193, 0.5);
				patch(trim, -0.042, 0.128, 0.011, 0.007, 0.006, 0.168);
				break;
			}
			case 'blouse': {
				const skirt = outlined(new THREE.CylinderGeometry(0.165, 0.188, 0.155, 24), toon(look.inner ?? look.bottom), 1.04);
				skirt.scale.z = 0.85;
				skirt.position.y = -0.007;
				P.add(skirt);
				for (const sx of [-1, 1]) {
					patch(trim, sx * 0.053, 0.251, 0.045, 0.026, 0.018, 0.116, sx * 0.5);
				}
				const ribbon = toon(look.hat ?? look.top);
				for (const sx of [-1, 1]) {
					patch(ribbon, sx * 0.025, 0.196, 0.011, 0.036, 0.009, 0.139, sx * 0.46);
					patch(ribbon, sx * 0.031, 0.23, 0.034, 0.018, 0.015, 0.144, sx * 0.3);
				}
				patch(toon(shade(look.hat ?? look.top, 0.82)), 0, 0.226, 0.015, 0.016, 0.014, 0.152);
				patch(trim, 0, 0.113, 0.009, 0.009, 0.007, 0.137);
				break;
			}
			default:
				break;
		}

		for (const sx of [-1, 1]) {
			const hip = new THREE.Group();
			hip.position.set(sx * 0.075, HIP_HEIGHT, 0);
			if (look.shorts) {
				// 반바지 + 맨다리 + 양말
				const pants = outlined(new THREE.CapsuleGeometry(0.068, 0.04, 4, 10), bottom, 1.07);
				pants.position.y = -0.04;
				const leg = outlined(new THREE.CapsuleGeometry(0.042, 0.08, 4, 10), skin, 1.08);
				leg.position.y = -0.12;
				const sock = mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.05, 12), toon(look.shorts), false);
				sock.position.y = -0.16;
				const line = mesh(new THREE.CapsuleGeometry(0.006, 0.06, 2, 6), trim, false);
				line.position.set(sx * 0.066, -0.04, 0);
				hip.add(pants, leg, sock, line);
			} else {
				const leg = outlined(new THREE.CapsuleGeometry(0.06, 0.1, 4, 10), bottom, 1.08);
				leg.position.y = -0.1;
				hip.add(leg);
				if (look.rolled) {
					const cuff = mesh(new THREE.TorusGeometry(0.058, 0.016, 6, 16), toon(shade(look.bottom, 1.15)), false);
					cuff.rotation.x = Math.PI / 2;
					cuff.position.y = -0.155;
					hip.add(cuff);
				}
			}
			const shoe = outlined(new THREE.SphereGeometry(0.065, 12, 10), toon(look.shoes ?? '#5b3a2e'), 1.08);
			shoe.scale.set(1, 0.7, 1.3);
			shoe.position.set(0, -0.19, 0.02);
			hip.add(shoe);
			if (look.sole) {
				const sole = mesh(BLOB, toon(look.sole), false);
				sole.scale.set(0.066, 0.018, 0.088);
				sole.position.set(0, -0.218, 0.02);
				hip.add(sole);
			}
			this.body.add(hip);
			this.legs.push(hip);
		}
		for (const sx of [-1, 1]) {
			const sh = new THREE.Group();
			sh.position.set(sx * SHOULDER_X, SHOULDER_Y, 0);
			const shortSleeve = outfit === 'striped' || outfit === 'blouse';
			const arm = outlined(new THREE.CapsuleGeometry(0.05, 0.12, 4, 10), shortSleeve ? skin : top, 1.08);
			arm.position.y = -0.09;
			const hand = outlined(new THREE.SphereGeometry(0.052, 12, 10), skin, 1.08);
			hand.position.y = HAND_Y;
			sh.add(arm, hand);
			if (shortSleeve) {
				const sleeve = outlined(new THREE.CapsuleGeometry(0.056, 0.041, 5, 12), top, 1.06);
				sleeve.position.y = -0.045;
				const hem = mesh(new THREE.TorusGeometry(0.05, 0.009, 6, 16), trim, false);
				hem.rotation.x = Math.PI / 2;
				hem.position.y = -0.091;
				sh.add(sleeve, hem);
			}
			// 소매 끝
			const cuffMat = outfit === 'track' || outfit === 'sweater' ? trim : outfit === 'cardigan' ? toon(look.trim ?? look.top) : null;
			if (cuffMat) {
				const cuff = mesh(new THREE.TorusGeometry(0.048, 0.014, 6, 16), cuffMat, false);
				cuff.rotation.x = Math.PI / 2;
				cuff.position.y = -0.148;
				sh.add(cuff);
			}
			if (outfit === 'track') stripe(sh, trim, sx * 0.047, -0.08, 0, 0.12, 0.007);
			this.pelvis.add(sh);
			this.arms.push(sh);
		}
		this.hand.position.set(0, HAND_Y, 0);
		this.arms[1]!.add(this.hand);

		const skull = outlined(new THREE.SphereGeometry(R, 32, 24), skin, 1.04);
		skull.scale.copy(SKULL);
		this.head.add(skull);
	}

	private buildFace(look: Look) {
		for (const side of [-1, 1]) {
			const root = new THREE.Group();
			const open = new THREE.Group();
			const iris = new THREE.Mesh(GEO.eye, eyeMaterial());
			iris.renderOrder = 2;
			// 윗눈꺼풀: 여자는 굵게 + 바깥 끝에 속눈썹 한 가닥
			const lid = mesh(look.lashes ? GEO.lidThick : GEO.lid, INK_MAT, false);
			lid.rotation.z = Math.PI * (look.lashes ? 0.13 : 0.16);
			lid.position.set(0, 0.006, 0.003);
			open.add(iris, lid);
			if (look.lashes) {
				const lash = mesh(GEO.lash, INK_MAT, false);
				lash.position.set(side * 0.066, 0.042, 0.003);
				lash.rotation.z = -side * 0.95;
				open.add(lash);
			}
			const happy = mesh(GEO.arc, INK_MAT, false);
			happy.scale.setScalar(FACE.eyeScale);
			const line = mesh(GEO.line, INK_MAT, false);
			root.add(open, happy, line);
			this.head.add(root);
			const brow = mesh(GEO.brow, BROW_MAT, false);
			this.head.add(brow);
			this.eyes.push({ root, open, happy, line, brow, side });

			const blush = mesh(GEO.blush, new THREE.MeshBasicMaterial({ color: '#ff9fb0', transparent: true, opacity: 0, depthWrite: false }), false);
			stick(blush, side * FACE.blushU, FACE.blushV, 0.004);
			blush.scale.set(1.3, 0.8, 1);
			if (this.blushes.length) blush.material = this.blushes[0]!.material;
			this.head.add(blush);
			this.blushes.push(blush);
		}
	}

	private buildMouth(): Record<MouthShape, THREE.Object3D> {
		const smile = mesh(GEO.mouthArc, INK_MAT, false);
		const sad = mesh(GEO.mouthArc, INK_MAT, false);
		const flatM = mesh(GEO.line, INK_MAT, false);
		const o = mesh(GEO.mouthO, MOUTH, false);
		const grin = mesh(GEO.mouthD, MOUTH, false);
		const all = { smile, sad, flat: flatM, o, grin };
		for (const m of Object.values(all)) this.head.add(m);
		return all;
	}

	private buildHair(look: Look) {
		const hairM = toon(look.hair);
		const h = this.head;
		if (look.style !== 'baseball' && look.style !== 'straight') {
			const cap = outlined(new THREE.SphereGeometry(R * 1.08, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.5), hairM, 1.03);
			cap.rotation.x = -0.35;
			const back = outlined(new THREE.SphereGeometry(R * 1.06, 28, 18, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.4), hairM, 1.03);
			back.rotation.x = -0.9;
			h.add(cap, back);
		}
		switch (look.style) {
			case 'short': {
				// 삐죽삐죽 세운 머리: 정수리에서 앞으로 기울어진 뭉치
				for (const [x, z, rz, rx, sc] of [
					[0.0, 0.1, 0.05, 0.55, 1.1],
					[0.1, 0.06, -0.45, 0.4, 0.95],
					[-0.1, 0.06, 0.45, 0.4, 0.95],
					[0.05, -0.04, -0.2, 0.1, 1.0],
					[-0.06, -0.06, 0.25, -0.1, 0.9],
					[0.0, -0.15, 0.0, -0.5, 0.85],
				] as const) {
					const spike = outlined(new THREE.ConeGeometry(0.065, 0.13, 8), hairM, 1.05);
					spike.position.set(x, R * 1.04, z);
					spike.rotation.set(rx, 0, rz);
					spike.scale.setScalar(sc);
					h.add(spike);
				}
				break;
			}
			case 'glasses': {
				const ahoge = mesh(new THREE.TorusGeometry(0.08, 0.012, 6, 16, Math.PI * 1.1), hairM);
				ahoge.position.set(0.02, R * 1.12, 0);
				ahoge.rotation.y = Math.PI / 2;
				h.add(ahoge);
				const frame = flat(INK);
				for (const sx of [-1, 1]) {
					const ring = mesh(new THREE.TorusGeometry(0.084, 0.011, 6, 28), frame, false);
					stick(ring, sx * FACE.eyeU, FACE.eyeV, 0.03);
					h.add(ring);
				}
				const bridge = mesh(new THREE.BoxGeometry(0.05, 0.011, 0.011), frame, false);
				stick(bridge, 0, FACE.eyeV + 0.02, 0.032);
				h.add(bridge);
				break;
			}
			case 'bandana': {
				const hatM = toon(look.hat ?? '#e85d5d');
				const band = outlined(new THREE.SphereGeometry(R * 1.12, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.32), hatM, 1.03);
				band.rotation.x = -0.25;
				const knot = outlined(new THREE.SphereGeometry(0.05, 10, 8), hatM, 1.08);
				knot.position.set(0, 0.12, -R * 1.05);
				h.add(band, knot);
				// 매듭 꼬리 둘
				for (const sx of [-1, 1]) {
					const tail = outlined(new THREE.ConeGeometry(0.045, 0.14, 4), hatM, 1.06);
					tail.position.set(sx * 0.05, 0.05, -R * 1.08);
					tail.rotation.set(-0.5, 0, Math.PI + sx * 0.5);
					h.add(tail);
				}
				// 두건 밖으로 나온 옆머리
				for (const sx of [-1, 1]) {
					const side = outlined(new THREE.SphereGeometry(0.08, 12, 10), hairM, 1.05);
					side.scale.set(0.7, 1.1, 1);
					side.position.set(sx * 0.27, 0.02, 0.0);
					h.add(side);
				}
				break;
			}
			case 'bob': {
				for (const sx of [-1, 1]) {
					const side = outlined(new THREE.SphereGeometry(0.13, 16, 12), hairM, 1.05);
					side.scale.set(0.6, 1.4, 1.0);
					side.position.set(sx * 0.27, -0.08, -0.02);
					h.add(side);
				}
				const fringe = outlined(
					new THREE.SphereGeometry(R * 1.09, 28, 16, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.2, Math.PI * 0.12),
					hairM,
					1.02,
				);
				fringe.rotation.x = -0.2;
				h.add(fringe);
				if (look.earrings) {
					for (const sx of [-1, 1]) {
						const e = mesh(new THREE.SphereGeometry(0.018, 10, 8), toon(look.earrings), false);
						e.position.set(sx * 0.315, -0.1, 0.0);
						h.add(e);
					}
				}
				break;
			}
			case 'wavy': {
				const long = outlined(new THREE.CapsuleGeometry(0.22, 0.25, 6, 16), hairM, 1.04);
				long.position.set(0, -0.2, -0.12);
				long.scale.set(1.25, 1, 0.7);
				const hatM = toon(look.hat ?? '#8e6bd6');
				const beret = outlined(new THREE.SphereGeometry(0.26, 24, 12), hatM, 1.04);
				beret.scale.set(1.15, 0.35, 1.15);
				beret.position.set(0.06, R * 0.95, -0.02);
				beret.rotation.z = -0.3;
				const nub = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.05, 6), hatM);
				nub.position.set(0.1, R * 1.07, -0.02);
				h.add(long, beret, nub);
				// 어깨까지 물결치는 옆머리
				for (const sx of [-1, 1]) {
					for (const [y, x, z, r] of [
						[-0.07, 0.27, -0.04, 0.082],
						[-0.17, 0.285, -0.055, 0.08],
						[-0.27, 0.275, -0.065, 0.072],
					] as const) {
						const wave = outlined(new THREE.SphereGeometry(r, 12, 10), hairM, 1.05);
						wave.position.set(sx * x, y, z);
						h.add(wave);
					}
				}
				break;
			}
			case 'pony': {
				const pony = outlined(new THREE.SphereGeometry(0.13, 16, 12), hairM, 1.05);
				pony.scale.set(0.9, 1.4, 0.9);
				pony.position.set(0, 0.02, -R * 1.15);
				pony.name = 'pony';
				h.add(pony);
				const rib = toon(look.hat ?? '#ff8fb1');
				for (const sx of [-1, 1]) {
					const c = outlined(new THREE.ConeGeometry(0.06, 0.12, 4), rib, 1.08);
					c.rotation.z = (sx * Math.PI) / 2;
					c.position.set(sx * 0.07, 0.16, -R * 1.0);
					h.add(c);
				}
				const k = outlined(new THREE.SphereGeometry(0.035, 8, 6), rib, 1.1);
				k.position.set(0, 0.16, -R * 1.02);
				h.add(k);
				break;
			}
			case 'cap': {
				const capM = toon('#eeeeee');
				const c = outlined(new THREE.SphereGeometry(R * 1.12, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.42), capM, 1.03);
				c.rotation.x = -0.15;
				const brim = outlined(new THREE.CylinderGeometry(0.2, 0.2, 0.025, 20, 1, false, -Math.PI / 2, Math.PI), capM, 1.04);
				brim.position.set(0, 0.13, 0.2);
				brim.rotation.x = 0.15;
				const logo = mesh(new THREE.CircleGeometry(0.05, 14), toon('#e85d5d'), false);
				stick(logo, 0, 0.2, 0.04);
				h.add(c, brim, logo);
				break;
			}
			case 'baseball': {
				const hair = outlined(new THREE.SphereGeometry(R * 1.047, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.57), hairM, 1.025);
				hair.scale.copy(SKULL);
				hair.rotation.x = -0.52;
				const color = look.hat ?? look.top;
				const fabric = toon(color);
				const crown = outlined(new THREE.SphereGeometry(R * 1.13, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.38), fabric, 1.035);
				crown.scale.set(1.04, 0.91, 1.03);
				crown.position.y = 0.019;
				const edging = toon(shade(color, 0.79));
				const seam = mesh(new THREE.TorusGeometry(0.325, 0.008, 6, 32), edging, false);
				seam.rotation.x = Math.PI / 2;
				seam.position.y = 0.132;
				const visor = outlined(BLOB, edging, 1.045);
				visor.scale.set(0.256, 0.022, 0.201);
				visor.position.set(0, 0.151, 0.275);
				visor.rotation.x = 0.21;
				const button = mesh(BLOB, fabric, false);
				button.scale.set(0.029, 0.013, 0.027);
				button.position.y = 0.331;
				const badge = mesh(new THREE.TorusGeometry(0.025, 0.006, 6, 18), toon(look.top), false);
				badge.position.set(0, 0.237, 0.25);
				badge.rotation.x = -0.72;
				h.add(hair, crown, seam, visor, button, badge);
				break;
			}
			case 'straight': {
				// 앞에서는 눈썹 위로 일자로 자르고, 양옆에서는 긴 머리로 이어진다.
				const radius = R * 1.057;
				const fringeDepth = Math.acos((FACE.browV + 0.009) / (radius * SKULL.y));
				const shell = new THREE.SphereGeometry(radius, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2);
				const positions = shell.getAttribute('position');
				const normals = shell.getAttribute('normal');
				const uv = shell.getAttribute('uv');
				for (let i = 0; i < positions.count; i++) {
					const azimuth = uv.getX(i) * Math.PI * 2;
					const front = THREE.MathUtils.smoothstep(Math.sin(azimuth), 0.12, 0.72);
					const depth = THREE.MathUtils.lerp(Math.PI * 0.74, fringeDepth, front);
					const polar = depth * (1 - uv.getY(i));
					const width = Math.sin(polar);
					const x = -width * Math.cos(azimuth);
					const y = Math.cos(polar);
					const z = width * Math.sin(azimuth);
					normals.setXYZ(i, x, y, z);
					positions.setXYZ(i, radius * x, radius * y, radius * z);
				}
				const fringe = outlined(shell, hairM, 1.025);
				fringe.scale.copy(SKULL);
				const length = outlined(new THREE.CapsuleGeometry(0.215, 0.26, 6, 20), hairM, 1.035);
				length.scale.set(1.27, 1, 0.78);
				length.position.set(0, -0.096, -0.166);
				h.add(fringe, length);
				for (const sx of [-1, 1]) {
					const side = outlined(BLOB, hairM, 1.04);
					side.scale.set(0.107, 0.248, 0.111);
					side.position.set(sx * 0.235, -0.12, -0.061);
					side.rotation.z = sx * 0.13;
					h.add(side);
				}
				const band = outlined(new THREE.TorusGeometry(0.302, 0.016, 8, 28, Math.PI), toon(look.hat ?? look.top), 1.025);
				band.scale.set(1.04, 1, 1.45);
				band.rotation.x = -0.06;
				band.position.set(0, 0.012, 0.12);
				h.add(band);
				break;
			}
		}
	}

	private buildProps(): Record<Exclude<HeldProp, null>, THREE.Object3D> {
		const cup = new THREE.Group();
		const body = outlined(new THREE.CylinderGeometry(0.05, 0.038, 0.07, 14), toon('#fff5e6'), 1.08);
		cup.add(body);
		cup.position.set(0, -0.03, 0.04);

		const chopsticks = new THREE.Group();
		for (const dx of [-0.012, 0.012]) {
			const s = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 5), toon('#d9b27a'), false);
			s.position.set(dx, -0.02, 0.07);
			s.rotation.x = Math.PI / 2 - 0.3;
			chopsticks.add(s);
		}

		const box = new THREE.Group();
		const metal = new THREE.MeshStandardMaterial({ color: '#d7dde3', metalness: 0.75, roughness: 0.3 });
		const b = outlined(new THREE.BoxGeometry(0.34, 0.26, 0.2), metal, 1.04);
		b.position.set(0.05, -0.17, 0);
		const handle = mesh(new THREE.TorusGeometry(0.05, 0.01, 6, 12, Math.PI), metal, false);
		handle.position.set(0.05, -0.03, 0);
		box.add(b, handle);

		const all = { cup, chopsticks, box };
		for (const p of Object.values(all)) {
			p.visible = false;
			this.hand.add(p);
		}
		return all;
	}

	/**
	 * 위에서 내려다보는 구도에서도 얼굴이 보이게, 카메라 쪽을 향한 사람은 고개를 살짝 든다 (시안처럼).
	 * 카메라가 높을수록, 몸이 카메라를 향할수록 많이 든다.
	 */
	private faceCheat(camera: THREE.Camera | undefined, wp: { x: number; z: number }): number {
		if (!camera) return 0;
		const c = camera.position;
		const dx = c.x - wp.x;
		const dz = c.z - wp.z;
		const flat = Math.hypot(dx, dz);
		const elev = Math.atan2(c.y - HEAD_LIFT, flat);
		const yaw = this.root.rotation.y;
		const facing = (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / (flat || 1);
		return clamp((elev - 0.15) * 1.1, 0, 0.4) * clamp(facing, 0, 1);
	}

	/** 매 프레임: 엔진 상태를 그대로 옮긴다 */
	update(time: number, camera?: THREE.Camera, faceCamera = false) {
		const ch = this.ch;
		this.root.visible = ch.visible;
		this.shadow.visible = ch.visible;
		if (!ch.visible) return;

		const wp = ch.worldPos();
		const pose = computePose(ch, time);
		this.root.position.set(wp.x, pose.rootY, wp.z);
		// 마주 보고 앉은 사람은 카메라 쪽으로 살짝 돌려 앉힌다 (연극의 '치팅'). 시선은 거의 그대로 둔다
		const cheat = ch.seat ? seatCheat(ch.seat) * ch.sitBlend : 0;
		this.root.rotation.y = ch.yaw + cheat;
		pose.headYaw -= cheat * 0.5;
		this.shadow.position.set(wp.x, 0.012, wp.z);
		const sh = clamp(1 - pose.rootY * 0.6, 0.6, 1);
		this.shadow.scale.setScalar(sh);

		const s = pose.squash;
		this.body.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
		this.body.position.y = pose.bob;
		this.pelvis.rotation.set(pose.lean, pose.torsoYaw, pose.roll, 'YXZ');
		// 카메라를 향한 사람은 옆 사람을 볼 때도 고개를 반쯤만 돌린다 (얼굴이 보이게)
		const fc = faceCamera ? this.faceCheat(camera, wp) : 0;
		const turn = 1 - (fc / 0.4) * 0.8;
		this.pelvis.rotation.y = pose.torsoYaw * turn;
		this.head.rotation.set(pose.headPitch - pose.lean * 0.4 - fc, pose.headYaw * turn, pose.headRoll - pose.roll * 0.5, 'YXZ');

		const [a0, a1] = this.arms as [THREE.Group, THREE.Group];
		a0.rotation.set(pose.arm0.x, 0, -pose.arm0.out, 'XZY');
		a1.rotation.set(pose.arm1.x, 0, pose.arm1.out, 'XZY');
		this.legs[0]!.rotation.x = pose.leg0;
		this.legs[1]!.rotation.x = pose.leg1;

		// 손에 든 것
		const held = ch.held ?? ch.carry;
		for (const [k, obj] of Object.entries(this.props)) obj.visible = held === k;
		// 컵은 기울지 않게 팔 회전을 되돌린다
		this.props.cup.rotation.set(-pose.arm1.x, 0, 0);
		this.props.box.rotation.set(-pose.arm1.x, 0, -pose.arm1.out);

		this.updateFace(time);
	}

	private updateFace(time: number) {
		const ch = this.ch;
		const f = computeFace(ch, time, this.seed);
		// 고개를 크게 돌리면 눈을 깜빡인다
		const turnSpeed = Math.abs(ch.headYaw - this.prevHeadYaw);
		this.prevHeadYaw = ch.headYaw;
		if (turnSpeed > 0.035 && time > this.turnBlinkUntil + 0.6) this.turnBlinkUntil = time + 0.14;
		let blink = f.blink;
		if (time < this.turnBlinkUntil) blink = Math.max(blink, 1 - Math.abs(this.turnBlinkUntil - time - 0.07) / 0.07);

		const lx = f.lookX * 0.035;
		const ly = f.lookY * 0.025;
		for (const e of this.eyes) {
			const shape: EyeShape = f.eyes;
			const u = e.side * FACE.eyeU + lx * (shape === 'open' || shape === 'big' || shape === 'small' ? 1 : 0.3);
			const v = FACE.eyeV + ly;
			stick(e.root, u, v, 0.004);
			const roundEye = shape === 'open' || shape === 'big' || shape === 'small';
			const closed = roundEye && blink > 0.75;
			e.open.visible = roundEye && !closed;
			e.happy.visible = shape === 'happy';
			e.line.visible = shape === 'line' || closed;
			if (e.open.visible) {
				const sc = FACE.eyeScale * (shape === 'big' ? 1.15 : shape === 'small' ? 0.68 : 1);
				e.open.scale.set(sc, sc * (1 - 0.85 * blink), sc);
			}
			if (e.happy.visible) e.happy.rotation.z = 0;
			e.line.scale.set((shape === 'line' ? 1 : 0.8) * FACE.eyeScale, 1, 1);
			// 눈썹
			const bv = FACE.browV + 0.022 * f.browLift + (f.eyes === 'big' ? 0.012 : 0);
			stick(e.brow, e.side * FACE.eyeU, bv, 0.004, Math.PI / 2 - e.side * 0.4 * f.browTilt);
		}

		for (const [k, m] of Object.entries(this.mouth)) m.visible = k === f.mouth;
		const m = this.mouth[f.mouth];
		const mo = f.mouthOpen;
		switch (f.mouth) {
			case 'smile':
				stick(m, 0, FACE.mouthV + 0.027, 0.003, Math.PI);
				m.scale.set(mo, mo, 1);
				break;
			case 'sad':
				stick(m, 0, FACE.mouthV, 0.003);
				m.scale.set(0.9, 0.8, 1);
				break;
			case 'flat':
				stick(m, 0, FACE.mouthV + 0.015, 0.003);
				m.scale.set(0.5, 1, 1);
				break;
			case 'o':
				stick(m, 0, FACE.mouthV + 0.01, 0.003);
				m.scale.set(0.85 + 0.15 * mo, mo, 1);
				break;
			case 'grin':
				stick(m, 0, FACE.mouthV + 0.03, 0.003);
				m.scale.set(mo, mo, 1);
				break;
		}

		this.blushMat.opacity = clamp(0.45 + 0.45 * f.blush, 0, 0.9);
	}

	dispose() {
		this.disposed = true;
		const shared = new Set<THREE.BufferGeometry>([...Object.values(GEO), BLOB]);
		this.root.traverse((o) => {
			if (o instanceof THREE.Mesh && !shared.has(o.geometry)) o.geometry.dispose();
		});
	}
}
