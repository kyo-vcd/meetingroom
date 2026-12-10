import * as THREE from 'three';
import type { Character } from '../engine/character';
import { clamp, lerp } from '../motion/math';
import { hash01, mesh, outlined, toon } from './materials';
import { computeFace, computePose } from './pose';

/**
 * 2D 그림 캐릭터. 정면 그림 한 장을 머리, 몸통, 팔, 다리로 잘라 관절처럼 움직인다.
 * 늘 카메라를 보고 서고(빌보드), 3D 캐릭터와 같은 자세 계산(computePose, computeFace)을 쓴다.
 */

export interface SpritePart {
	url: string;
	/** 원본 그림에서의 위치 (px) */
	x: number;
	y: number;
	w: number;
	h: number;
	/** 관절 위치 (px) */
	pivot?: [number, number];
}

export interface SpriteSheet {
	width: number;
	height: number;
	/** 발바닥과 머리 꼭대기 (px) */
	feet: number;
	top: number;
	parts: Record<string, SpritePart>;
}

/** 발에서 머리 꼭대기까지 (m). 3D 캐릭터와 비슷하게 */
const HEIGHT = 1.1;

const loader = new THREE.TextureLoader();
const texCache = new Map<string, THREE.Texture>();
const matCache = new Map<string, THREE.MeshBasicMaterial>();
function partMaterial(url: string): THREE.MeshBasicMaterial {
	let m = matCache.get(url);
	if (!m) {
		let tex = texCache.get(url);
		if (!tex) {
			tex = loader.load(url);
			tex.colorSpace = THREE.SRGBColorSpace;
			tex.anisotropy = 4;
			texCache.set(url, tex);
		}
		m = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide });
		matCache.set(url, m);
	}
	return m;
}

const SPRITE_SHEETS: Record<string, () => Promise<SpriteSheet>> = {
	// 3D 장면에 2D 한 명만 섞이면 어색해서 꺼 둠. 다시 켜려면 아래 줄 주석 해제.
	// sua: () => import('./sprites/sua2d').then((m) => m.SHEET),
};

/** 2D 그림이 있는 외형인지 */
export function hasSprite(lookKey: string): boolean {
	return lookKey in SPRITE_SHEETS;
}

export class SpriteRig {
	readonly id: string;
	readonly root = new THREE.Group();
	readonly shadow: THREE.Mesh;
	private readonly body = new THREE.Group();
	private readonly torso = new THREE.Group();
	private readonly head = new THREE.Group();
	private readonly arms: THREE.Group[] = [new THREE.Group(), new THREE.Group()];
	private readonly legs: THREE.Group[] = [new THREE.Group(), new THREE.Group()];
	private readonly hand = new THREE.Group();
	private readonly overlays: Record<string, THREE.Mesh> = {};
	private readonly props: Record<string, THREE.Object3D>;
	private readonly seed: number;
	private sheet: SpriteSheet | null = null;
	private scale = 1;
	/** 서 있을 때 엉덩이 높이 (m) */
	private hipY = 0.3;
	private disposed = false;
	private readonly headBase = new THREE.Vector2();

	constructor(readonly ch: Character) {
		this.id = ch.id;
		this.seed = hash01(ch.id);
		this.root.name = `sprite:${ch.id}`;
		this.root.add(this.body);
		this.shadow = mesh(
			new THREE.CircleGeometry(0.27, 20),
			new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.18, depthWrite: false }),
			false,
		);
		this.shadow.rotation.x = -Math.PI / 2;
		this.props = this.buildProps();
		SPRITE_SHEETS[ch.lookKey]?.().then((s) => {
			if (!this.disposed) this.build(s);
		});
	}

	dispose() {
		this.disposed = true;
	}

	private build(sheet: SpriteSheet) {
		this.sheet = sheet;
		const s = HEIGHT / (sheet.feet - sheet.top);
		this.scale = s;
		const P = sheet.parts;
		const cx = P.torso!.pivot![0];
		const feet = sheet.feet;
		/** 그림 px → 발 가운데 기준 m */
		const at = (px: number, py: number) => new THREE.Vector2((px - cx) * s, (feet - py) * s);
		this.hipY = at(0, P.torso!.pivot![1]).y;

		const place = (group: THREE.Group, parent: THREE.Object3D, name: string, z: number, parentPivot: THREE.Vector2) => {
			const p = P[name]!;
			const pv = at(...p.pivot!);
			group.position.set(pv.x - parentPivot.x, pv.y - parentPivot.y, z);
			parent.add(group);
			const m = new THREE.Mesh(new THREE.PlaneGeometry(p.w * s, p.h * s), partMaterial(p.url));
			const c = at(p.x + p.w / 2, p.y + p.h / 2);
			m.position.set(c.x - pv.x, c.y - pv.y, 0);
			group.add(m);
			return pv;
		};
		const origin = new THREE.Vector2(0, 0);
		place(this.legs[0]!, this.body, 'leg0', -0.004, origin);
		place(this.legs[1]!, this.body, 'leg1', -0.004, origin);
		const tp = place(this.torso, this.body, 'torso', 0, origin);
		place(this.arms[0]!, this.torso, 'arm0', 0.004, tp);
		const a1 = place(this.arms[1]!, this.torso, 'arm1', 0.004, tp);
		const hp = place(this.head, this.torso, 'head', 0.008, tp);
		this.headBase.set(this.head.position.x, this.head.position.y);

		// 얼굴 덧그림 (눈 감음, 입 모양)
		for (const name of ['blink0', 'blink1', 'mouthClosed', 'mouthSad', 'mouthO']) {
			const p = P[name];
			if (!p) continue;
			const m = new THREE.Mesh(new THREE.PlaneGeometry(p.w * s, p.h * s), partMaterial(p.url));
			const c = at(p.x + p.w / 2, p.y + p.h / 2);
			m.position.set(c.x - hp.x, c.y - hp.y, 0.002);
			m.visible = false;
			this.head.add(m);
			this.overlays[name] = m;
		}

		// 손 (오른쪽 그림 팔 끝): 찻잔, 젓가락을 든다
		const arm1 = P.arm1!;
		const hand = at(arm1.x + arm1.w * 0.6, arm1.y + arm1.h * 0.92);
		this.hand.position.set(hand.x - a1.x, hand.y - a1.y, 0.03);
		this.arms[1]!.add(this.hand);
	}

	private buildProps(): Record<string, THREE.Object3D> {
		const cup = outlined(new THREE.CylinderGeometry(0.045, 0.034, 0.065, 14), toon('#fff5e6'), 1.08);
		const chopsticks = new THREE.Group();
		for (const dx of [-0.012, 0.012]) {
			const st = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.2, 5), toon('#d9b27a'), false);
			st.position.set(dx, 0.04, 0);
			st.rotation.z = 0.5;
			chopsticks.add(st);
		}
		const box = outlined(new THREE.BoxGeometry(0.26, 0.17, 0.16), toon('#c9ced6'), 1.03);
		box.position.y = -0.06;
		const props = { cup, chopsticks, box };
		for (const o of Object.values(props)) {
			o.visible = false;
			this.hand.add(o);
		}
		return props;
	}

	update(time: number, camera?: THREE.Camera) {
		const ch = this.ch;
		this.root.visible = ch.visible;
		this.shadow.visible = ch.visible;
		if (!ch.visible || !this.sheet) return;

		const wp = ch.worldPos();
		const pose = computePose(ch, time);
		this.root.position.set(wp.x, 0, wp.z);
		// 늘 카메라를 본다 (세로축으로만 돈다)
		if (camera) this.root.rotation.y = Math.atan2(camera.position.x - wp.x, camera.position.z - wp.z);
		this.shadow.position.set(wp.x, 0.012, wp.z);
		this.shadow.scale.setScalar(clamp(1 - (ch.lift + 0.0) * 0.6, 0.6, 1));

		// 앉으면 엉덩이를 자리 높이로, 다리는 앞으로 나와 짧아 보인다
		const sit = ch.sitBlend;
		const seatY = ch.seat ? ch.seat.height + 0.03 : this.hipY;
		const hip = lerp(this.hipY, seatY, sit) + ch.lift + pose.bob;
		const sq = pose.squash;
		this.body.position.y = hip - this.hipY * sq;
		this.body.scale.set(1 / Math.sqrt(sq), sq, 1);

		this.legs.forEach((g, i) => {
			const a = i === 0 ? pose.leg0 : pose.leg1;
			g.scale.y = clamp(0.42 + 0.58 * Math.cos(a), 0.42, 1);
			g.rotation.z = (i === 0 ? -1 : 1) * 0.04 * sit;
		});

		// 몸통: 좌우 기울기, 앞으로 숙이면 살짝 내려앉는다
		this.torso.rotation.z = -pose.roll * 0.8;
		this.torso.scale.y = 1 - 0.06 * clamp(pose.lean, 0, 1);

		// 팔: 옆으로 벌림은 그대로, 앞으로 들면 짧아지고 안쪽으로 모인다
		const arms = [pose.arm0, pose.arm1];
		this.arms.forEach((g, i) => {
			const a = arms[i]!;
			const side = i === 0 ? -1 : 1;
			const fwd = Math.sin(-a.x);
			g.rotation.z = side * (a.out - 0.16) - side * 0.45 * Math.max(0, fwd);
			g.scale.y = Math.cos(a.x) * 0.85 + 0.15 * Math.sign(Math.cos(a.x) || 1);
		});

		// 머리: 고개 돌림은 옆으로 살짝 밀고 기울인다. 숙이면 조금 내려온다
		const yaw = clamp(pose.headYaw, -1, 1);
		this.head.rotation.z = -yaw * 0.12 + pose.headRoll * 0.8 - pose.roll * 0.4;
		this.head.position.x = this.headBase.x + yaw * 0.025;
		this.head.position.y = this.headBase.y - clamp(pose.headPitch, -0.3, 0.6) * 0.03;

		// 손에 든 것
		const held = ch.held ?? ch.carry;
		for (const [k, o] of Object.entries(this.props)) o.visible = held === k;

		this.updateFace(time);
	}

	private updateFace(time: number) {
		const ch = this.ch;
		const f = computeFace(ch, time, this.seed);
		const o = this.overlays;
		const closed = f.blink > 0.6 || f.eyes === 'line' || f.eyes === 'happy';
		if (o.blink0) o.blink0.visible = closed;
		if (o.blink1) o.blink1.visible = closed;
		// 그림의 입은 활짝 웃는 입. 그 밖의 입은 덧그린다
		let mouth: 'open' | 'closed' | 'sad' | 'o';
		switch (f.mouth) {
			case 'grin':
				mouth = 'open';
				break;
			case 'sad':
				mouth = 'sad';
				break;
			case 'o':
				if (ch.expression === 'talk') mouth = f.mouthOpen > 0.6 ? 'open' : 'closed';
				else if (ch.expression === 'chew') mouth = f.mouthOpen > 0.6 ? 'o' : 'closed';
				else mouth = 'o';
				break;
			default:
				mouth = 'closed';
		}
		if (o.mouthClosed) o.mouthClosed.visible = mouth === 'closed';
		if (o.mouthSad) o.mouthSad.visible = mouth === 'sad';
		if (o.mouthO) o.mouthO.visible = mouth === 'o';
	}
}
