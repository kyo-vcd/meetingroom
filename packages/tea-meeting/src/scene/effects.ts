import * as THREE from 'three';
import type { Character } from '../engine/character';
import type { EmoteKind } from '../engine/vocab';
import type { World } from '../engine/world';
import { clamp, smoothstep } from '../motion/math';
import { canvasTexture, FONT, INK, mesh, outlined, toon } from './materials';
import { TABLE_TOP } from './room';

// ---------- 이모트 그림 ----------

let emoteTex: Record<EmoteKind, THREE.Texture> | null = null;
function emoteTextures(): Record<EmoteKind, THREE.Texture> {
	if (emoteTex) return emoteTex;
	const heart = (c: CanvasRenderingContext2D, cx: number, cy: number, s: number, fill: string) => {
		c.save();
		c.translate(cx, cy);
		c.scale(s, s);
		c.beginPath();
		c.moveTo(0, 38);
		c.bezierCurveTo(-60, 0, -40, -50, 0, -22);
		c.bezierCurveTo(40, -50, 60, 0, 0, 38);
		c.fillStyle = fill;
		c.fill();
		c.lineWidth = 6 / s;
		c.strokeStyle = INK;
		c.stroke();
		c.beginPath();
		c.ellipse(-20, -14, 8, 5, -0.6, 0, Math.PI * 2);
		c.fillStyle = '#ffd1dc';
		c.fill();
		c.restore();
	};
	const text = (t: string, color: string) =>
		canvasTexture(128, 128, (c) => {
			c.font = `900 100px ${FONT}`;
			c.textAlign = 'center';
			c.textBaseline = 'middle';
			c.lineWidth = 12;
			c.strokeStyle = INK;
			c.strokeText(t, 64, 70);
			c.fillStyle = color;
			c.fillText(t, 64, 70);
		});
	emoteTex = {
		heart: canvasTexture(128, 128, (c) => heart(c, 64, 70, 1, '#ff4d6d')),
		cloud: canvasTexture(160, 160, (c) => {
			c.fillStyle = '#9aa3b5';
			c.strokeStyle = INK;
			c.lineWidth = 5;
			c.beginPath();
			c.arc(55, 70, 26, Math.PI * 0.5, Math.PI * 1.5);
			c.arc(80, 50, 30, Math.PI, 0);
			c.arc(110, 70, 24, Math.PI * 1.5, Math.PI * 0.5);
			c.closePath();
			c.fill();
			c.stroke();
			c.strokeStyle = '#6fa8e8';
			c.lineWidth = 6;
			c.lineCap = 'round';
			for (const [x, y] of [
				[55, 110],
				[82, 122],
				[108, 108],
			] as const) {
				c.beginPath();
				c.moveTo(x, y);
				c.lineTo(x - 5, y + 18);
				c.stroke();
			}
		}),
		sweat: canvasTexture(96, 96, (c) => {
			c.beginPath();
			c.moveTo(48, 12);
			c.quadraticCurveTo(80, 60, 48, 82);
			c.quadraticCurveTo(16, 60, 48, 12);
			c.fillStyle = '#8fd0ff';
			c.fill();
			c.lineWidth = 5;
			c.strokeStyle = INK;
			c.stroke();
		}),
		sparkle: canvasTexture(128, 128, (c) => {
			const star = (x: number, y: number, r: number, col: string) => {
				c.beginPath();
				for (let i = 0; i < 8; i++) {
					const a = (i / 8) * Math.PI * 2;
					const rr = i % 2 ? r * 0.35 : r;
					c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
				}
				c.closePath();
				c.fillStyle = col;
				c.fill();
				c.lineWidth = 4;
				c.strokeStyle = INK;
				c.stroke();
			};
			star(58, 66, 42, '#ffe066');
			star(104, 26, 18, '#fff3a6');
			star(22, 108, 12, '#fff3a6');
		}),
		exclaim: text('!', '#ffd23f'),
		question: text('?', '#8fd0ff'),
		dots: canvasTexture(160, 96, (c) => {
			c.fillStyle = '#ffffff';
			c.strokeStyle = INK;
			c.lineWidth = 5;
			c.beginPath();
			c.roundRect(8, 8, 144, 70, 30);
			c.fill();
			c.stroke();
			c.fillStyle = INK;
			for (const x of [50, 80, 110]) {
				c.beginPath();
				c.arc(x, 43, 9, 0, Math.PI * 2);
				c.fill();
			}
		}),
	};
	return emoteTex;
}

const EMOTE_SIZE: Record<EmoteKind, number> = { heart: 0.3, cloud: 0.42, sweat: 0.2, sparkle: 0.36, exclaim: 0.3, question: 0.3, dots: 0.34 };

function sprite(tex: THREE.Texture): THREE.Sprite {
	const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
	s.renderOrder = 10;
	return s;
}

/** 톡 튀어나왔다가 자리 잡는 크기 */
function popScale(t: number): number {
	if (t >= 0.32) return 1;
	const u = t / 0.32;
	return Math.sin(u * Math.PI * 0.75) / Math.sin(Math.PI * 0.75) * (1 + 0.25 * (1 - u));
}

// ---------- 소품 ----------

function teaCup(color: string): THREE.Group {
	const g = new THREE.Group();
	const saucer = mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.015, 20), toon('#ffffff'));
	const c = outlined(new THREE.CylinderGeometry(0.06, 0.045, 0.08, 18), toon(color), 1.08);
	c.position.y = 0.05;
	c.name = 'cup';
	const tea = mesh(new THREE.CircleGeometry(0.052, 18), new THREE.MeshBasicMaterial({ color: '#c9a24a' }), false);
	tea.rotation.x = -Math.PI / 2;
	tea.position.y = 0.088;
	tea.name = 'tea';
	g.add(saucer, c, tea);
	return g;
}

function jjajang(): THREE.Group {
	const g = new THREE.Group();
	const pts: THREE.Vector2[] = [];
	for (let i = 0; i <= 10; i++) {
		const t = i / 10;
		pts.push(new THREE.Vector2(0.06 + 0.1 * Math.sin((t * Math.PI) / 2), t * 0.1));
	}
	const bowl = outlined(new THREE.LatheGeometry(pts, 24), toon('#ffffff', { side: THREE.DoubleSide }), 1.06);
	const rim = mesh(new THREE.TorusGeometry(0.158, 0.008, 6, 28), toon('#d33f3f'), false);
	rim.rotation.x = Math.PI / 2;
	rim.position.y = 0.085;
	const noodle = mesh(new THREE.SphereGeometry(0.14, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.6), toon('#3d2412'), false);
	noodle.scale.y = 0.55;
	noodle.position.y = 0.05;
	noodle.name = 'noodle';
	g.add(bowl, rim, noodle);
	for (let i = 0; i < 4; i++) {
		const cu = mesh(new THREE.BoxGeometry(0.06, 0.012, 0.012), toon('#7dc95e'), false);
		cu.position.set(-0.03 + i * 0.02, 0.105, -0.02 + (i % 2) * 0.03);
		cu.rotation.y = i * 0.7;
		g.add(cu);
	}
	const plate = mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.015, 16), toon('#ffffff'));
	plate.position.set(0.22, 0.008, 0.02);
	const dm = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 14), toon('#ffd93b'), false);
	dm.position.set(0.22, 0.022, 0.02);
	g.add(plate, dm);
	return g;
}

const STEAM_MAT = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false });
function steam(): THREE.Group {
	const g = new THREE.Group();
	for (let i = 0; i < 3; i++) g.add(mesh(new THREE.SphereGeometry(0.03 + i * 0.008, 10, 8), STEAM_MAT, false));
	return g;
}

interface PlacedProp {
	obj: THREE.Group;
	seat: string;
	t0: number;
	steam?: THREE.Group;
}

interface ArrowView {
	group: THREE.Group;
	tube: THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial>;
	head: THREE.Mesh;
	from: string;
	to: string;
	key: string;
}

const ARROW_SEGMENTS = 40;
const ARROW_RADIAL = 6;

/** 캐릭터 밖의 모든 것: 이모트, 화살표, 하트 폭죽, 탁자 위 소품 */
export class StageFx {
	readonly group = new THREE.Group();
	private emotes = new Map<string, { sprite: THREE.Sprite; kind: EmoteKind }>();
	private meetingCups: PlacedProp[] = [];
	private teaCups: PlacedProp[] = [];
	private bowls: PlacedProp[] = [];
	private arrows: ArrowView[] = [];
	private bursts: { group: THREE.Group; t0: number; vel: THREE.Vector3[] }[] = [];
	private burstCount = 0;
	private heartTex: THREE.Texture;

	constructor(private readonly world: World) {
		this.group.name = 'fx';
		this.heartTex = emoteTextures().heart;
		for (const c of world.props.meetingCups) {
			const obj = teaCup('#fff5e6');
			obj.position.set(c.x, TABLE_TOP, c.z);
			this.group.add(obj);
			this.meetingCups.push({ obj, seat: c.seat, t0: 0 });
		}
	}

	update(time: number) {
		const w = this.world;
		this.syncProps(time);
		this.updateEmotes(time);
		this.updateArrows(time);
		this.updateBursts(time);
		// 차를 마시는 사람의 컵은 탁자에서 사라지고 손에 들린다
		const drinking = new Set<string>();
		for (const ch of w.chars.values()) if (ch.held === 'cup' && ch.seat) drinking.add(ch.seat.id);
		for (const p of [...this.meetingCups, ...this.teaCups]) {
			const cup = p.obj.getObjectByName('cup');
			const tea = p.obj.getObjectByName('tea');
			const inHand = drinking.has(p.seat);
			if (cup) cup.visible = !inHand;
			if (tea) tea.visible = !inHand;
			if (p.steam) p.steam.visible = !inHand;
		}
	}

	private syncProps(time: number) {
		const w = this.world;
		while (this.teaCups.length < w.props.teaCups.length) {
			const c = w.props.teaCups[this.teaCups.length]!;
			const obj = teaCup(c.color);
			obj.position.set(c.x, TABLE_TOP, c.z);
			const st = steam();
			obj.add(st);
			this.group.add(obj);
			this.teaCups.push({ obj, seat: c.seat, t0: c.t, steam: st });
		}
		while (this.bowls.length < w.props.bowls.length) {
			const b = w.props.bowls[this.bowls.length]!;
			const obj = jjajang();
			obj.position.set(b.x, w.stage.counter.height + 0.045, b.z);
			this.group.add(obj);
			this.bowls.push({ obj, seat: b.stool, t0: b.t });
		}
		// 놓이는 순간 살짝 튀어 오른다
		for (const p of [...this.teaCups, ...this.bowls]) {
			const s = popScale(time - p.t0);
			p.obj.scale.setScalar(Math.max(0.001, s));
			if (p.steam) {
				p.steam.children.forEach((m, i) => {
					const k = ((time * 0.45 + i / 3) % 1 + 1) % 1;
					m.position.set(Math.sin(time * 1.3 + i * 2.1) * 0.025, 0.1 + k * 0.28, 0);
					m.scale.setScalar(0.6 + k * 0.8);
					m.visible = true;
				});
				STEAM_MAT.opacity = 0.35;
			}
		}
		// 다 먹을수록 면이 줄어든다
		for (const p of this.bowls) {
			const ch = [...w.chars.values()].find((c) => c.seat?.id === p.seat);
			const noodle = p.obj.getObjectByName('noodle');
			if (noodle && ch) {
				const eaten = clamp((time - p.t0 - 4) / 40, 0, 0.6);
				noodle.scale.y = 0.55 * (1 - eaten);
			}
		}
	}

	private updateEmotes(time: number) {
		const w = this.world;
		const tex = emoteTextures();
		for (const ch of w.chars.values()) {
			const e = ch.visible ? ch.emote : null;
			let view = this.emotes.get(ch.id);
			if (!e) {
				if (view) view.sprite.visible = false;
				continue;
			}
			if (!view || view.kind !== e.kind) {
				if (view) this.group.remove(view.sprite);
				view = { sprite: sprite(tex[e.kind]), kind: e.kind };
				this.emotes.set(ch.id, view);
				this.group.add(view.sprite);
			}
			const sp = view.sprite;
			sp.visible = true;
			const head = ch.headPos();
			const size = EMOTE_SIZE[e.kind];
			const fade = Number.isFinite(e.dur) && e.dur < 1e6 ? clamp((e.dur - e.t) / 0.3, 0, 1) : 1;
			const scale = size * popScale(e.t) * (0.6 + 0.4 * fade);
			sp.scale.set(scale, scale, 1);
			sp.material.opacity = fade;
			let x = head.x;
			let y = head.y + 0.5;
			let z = head.z;
			switch (e.kind) {
				case 'sweat':
					x += 0.3;
					y = head.y + 0.18 - 0.08 * smoothstep(clamp(e.t / 1.2, 0, 1));
					z += 0.1;
					break;
				case 'heart':
					y += 0.04 * Math.sin(time * 5 + ch.id.length);
					sp.scale.multiplyScalar(1 + 0.08 * Math.max(0, Math.sin(time * 9)));
					break;
				case 'cloud':
					y += 0.08 + 0.025 * Math.sin(time * 1.7 + ch.id.length);
					break;
				case 'sparkle':
					sp.material.rotation = time * 1.4;
					y += 0.05;
					break;
				case 'exclaim':
				case 'question':
					y += 0.05 * Math.max(0, Math.sin(e.t * 12)) * (1 - clamp(e.t / 0.6, 0, 1));
					break;
				case 'dots':
					break;
			}
			sp.position.set(x, y, z);
		}
	}

	private headOf(id: string): THREE.Vector3 | null {
		const ch: Character | undefined = this.world.get(id);
		if (!ch || !ch.visible) return null;
		const h = ch.headPos();
		return new THREE.Vector3(h.x, h.y + 0.12, h.z);
	}

	private updateArrows(time: number) {
		const list = this.world.ui.arrows;
		// 화살표가 지워졌으면 같이 지운다
		const keys = new Set(list.map((a) => `${a.from}>${a.to}@${a.t0}`));
		this.arrows = this.arrows.filter((v) => {
			if (keys.has(v.key)) return true;
			this.group.remove(v.group);
			v.tube.geometry.dispose();
			return false;
		});
		for (const a of list) {
			const key = `${a.from}>${a.to}@${a.t0}`;
			let v = this.arrows.find((x) => x.key === key);
			const pa = this.headOf(a.from);
			const pb = this.headOf(a.to);
			if (!pa || !pb) continue;
			const mid = pa.clone().lerp(pb, 0.5);
			mid.y += 0.45 + pa.distanceTo(pb) * 0.22;
			// 시작과 끝은 머리에서 조금 떨어진 곳
			const dir = pb.clone().sub(pa).normalize();
			const start = pa.clone().addScaledVector(dir, 0.22);
			const end = pb.clone().addScaledVector(dir, -0.26);
			const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
			if (!v) {
				const mat = new THREE.MeshBasicMaterial({ color: '#ff9fb8', transparent: true, opacity: 0.95, depthTest: false });
				const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, ARROW_SEGMENTS, 0.022, ARROW_RADIAL, false), mat);
				tube.renderOrder = 8;
				const head = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.13, 10), mat);
				head.renderOrder = 8;
				const group = new THREE.Group();
				group.add(tube, head);
				this.group.add(group);
				v = { group, tube, head, from: a.from, to: a.to, key };
				this.arrows.push(v);
			} else if (Math.floor(time * 20) % 3 === 0) {
				// 사람이 고개를 움직이니 가끔 다시 그린다
				v.tube.geometry.dispose();
				v.tube.geometry = new THREE.TubeGeometry(curve, ARROW_SEGMENTS, 0.022, ARROW_RADIAL, false);
			}
			const p = smoothstep(clamp((time - a.t0) / a.dur, 0, 1));
			const segs = Math.max(1, Math.round(p * ARROW_SEGMENTS));
			v.tube.geometry.setDrawRange(0, segs * ARROW_RADIAL * 6);
			const tip = curve.getPoint(p);
			const tan = curve.getTangent(Math.min(p, 0.999));
			v.head.position.copy(tip);
			v.head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
			const mat = v.tube.material;
			if (a.mutual) {
				mat.color.set('#ff3d68');
				const beat = 1 + 0.25 * Math.max(0, Math.sin(time * 8));
				v.head.scale.setScalar(beat);
			} else {
				mat.color.set('#ff9fb8');
				v.head.scale.setScalar(1);
			}
		}
	}

	private updateBursts(time: number) {
		const w = this.world;
		while (this.burstCount < w.ui.bursts.length) {
			const b = w.ui.bursts[this.burstCount++]!;
			const group = new THREE.Group();
			const vel: THREE.Vector3[] = [];
			for (let i = 0; i < 9; i++) {
				const s = sprite(this.heartTex);
				s.scale.setScalar(0.16);
				group.add(s);
				const a = (i / 9) * Math.PI * 2;
				vel.push(new THREE.Vector3(Math.cos(a) * 0.9, 1.4 + (i % 3) * 0.35, Math.sin(a) * 0.5));
			}
			const big = sprite(this.heartTex);
			group.add(big);
			vel.push(new THREE.Vector3(0, 0, 0));
			group.position.set(b.x, b.y, b.z);
			this.group.add(group);
			this.bursts.push({ group, t0: b.t0, vel });
		}
		this.bursts = this.bursts.filter((b) => {
			const t = time - b.t0;
			if (t > 1.8) {
				this.group.remove(b.group);
				return false;
			}
			b.group.children.forEach((s, i) => {
				const sp = s as THREE.Sprite;
				const v = b.vel[i]!;
				const fade = 1 - smoothstep(clamp((t - 1.0) / 0.8, 0, 1));
				sp.material.opacity = fade;
				if (v.lengthSq() === 0) {
					sp.scale.setScalar(0.5 * popScale(t) * (1 + 0.1 * Math.sin(t * 14)));
					sp.position.y = 0.15 * t;
				} else {
					sp.position.set(v.x * t, v.y * t - 1.6 * t * t, v.z * t);
				}
			});
			return true;
		});
	}
}
