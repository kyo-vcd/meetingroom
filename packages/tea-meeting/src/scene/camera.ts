import * as THREE from 'three';
import type { Shot, World } from '../engine/world';
import { seatCheat } from './room';

export interface ShotDef {
	pos: [number, number, number];
	look: [number, number, number];
	fov: number;
}

/** 세로 390×844 화면에 맞춘 기본 구도 */
export const SHOTS: Record<Shot, ShotDef> = {
	overview: { pos: [0, 11.2, 12.4], look: [0, 0.3, 0.1], fov: 40 },
	meeting: { pos: [0, 6.3, 6.9], look: [0, 0.45, -0.95], fov: 44 },
	tea: { pos: [0, 4.6, 5.0], look: [0, 0.75, -3.75], fov: 50 },
	counter: { pos: [0.75, 2.4, 9.0], look: [0.75, 0.85, 3.9], fov: 36 },
	/** 엔딩 전체 구도: 시안처럼 앞에서 낮게 비스듬히 내려다본다 */
	cafe: { pos: [-0.45, 15.9, 26.6], look: [-0.45, 1.05, 0.25], fov: 18 },
};

const ASPECT = 390 / 844;

/** 말하는 사람을 맞은편 어깨 너머에서 잡는다. 얼굴이 향한 쪽(카메라 쪽으로 돌려 앉은 방향)에 선다 */
export function speakerShot(w: World, id: string): ShotDef | null {
	const ch = w.get(id);
	if (!ch || !ch.seat) return null;
	const h = ch.headPos();
	const yaw = ch.seat.yaw + seatCheat(ch.seat);
	const fx = Math.sin(yaw);
	const fz = Math.cos(yaw);
	const d = 3.7;
	return {
		pos: [h.x + fx * d, h.y + 1.25, h.z + fz * d + 0.3],
		look: [h.x + fx * 0.3, h.y + 0.05, h.z],
		fov: 44,
	};
}

/**
 * 점들이 모두 화면에 들어오게 하는 가장 가까운 구도.
 * dir은 보는 곳에서 카메라 쪽 방향.
 */
export function framePoints(points: THREE.Vector3[], dir: THREE.Vector3, fov: number, opts: { margin?: number; minDist?: number } = {}): ShotDef {
	const box = new THREE.Box3().setFromPoints(points);
	const center = box.getCenter(new THREE.Vector3());
	const d0 = dir.clone().normalize();
	const right = new THREE.Vector3(0, 1, 0).cross(d0).normalize();
	const up = d0.clone().cross(right).normalize();
	const tanV = Math.tan(THREE.MathUtils.degToRad(fov / 2));
	const tanH = tanV * ASPECT;
	const margin = opts.margin ?? 0.25;
	let dist = opts.minDist ?? 3;
	for (const p of points) {
		const o = p.clone().sub(center);
		const depth = o.dot(d0);
		dist = Math.max(dist, (Math.abs(o.dot(right)) + margin) / tanH + depth, (Math.abs(o.dot(up)) + margin) / tanV + depth);
	}
	const pos = center.clone().addScaledVector(d0, dist);
	return { pos: pos.toArray() as ShotDef['pos'], look: center.toArray() as ShotDef['look'], fov };
}

const TEA_DIR = new THREE.Vector3(0, 0.72, 1);
const COUNTER_DIR = new THREE.Vector3(0, 0.24, 1);

/** 엔딩: 앉아 있는 몇 사람(한 커플, 솔로 둘)을 화면 폭에 맞춰 잡는다 */
export function groupShot(w: World, ids: string[], shot: 'tea' | 'counter'): ShotDef | null {
	const pts: THREE.Vector3[] = [];
	for (const id of ids) {
		const ch = w.get(id);
		if (!ch) continue;
		const s = ch.seat?.seat ?? ch.pos;
		const headY = ch.seat ? ch.seat.height + 0.6 : 0.8;
		// 머리 양옆, 머리 위 이모트, 발치
		pts.push(
			new THREE.Vector3(s.x, headY + 0.7, s.z),
			new THREE.Vector3(s.x - 0.28, headY, s.z),
			new THREE.Vector3(s.x + 0.28, headY, s.z),
			new THREE.Vector3(s.x, 0.35, s.z + 0.3),
		);
	}
	if (!pts.length) return null;
	if (shot === 'counter') {
		const c = w.stage.counter;
		const yaw = w.stage.shopYaw;
		const fx = Math.sin(yaw);
		const fz = Math.cos(yaw);
		// 카운터 앞 모서리 (가게와 함께 돌아가 있다)
		for (const id of ids) {
			const s = w.ch(id).seat?.seat;
			if (s) pts.push(new THREE.Vector3(s.x + fx * (c.z1 - 3.7), c.height, s.z + fz * (c.z1 - 3.7)));
		}
		// 비스듬한 가게를 정면에서 잡는다. 혼자면 너무 꽉 차지 않게 조금 물러난다
		const dir = new THREE.Vector3(fx, COUNTER_DIR.y, fz);
		return framePoints(pts, dir, 40, { minDist: ids.length === 1 ? 4.2 : 3.2, margin: 0.15 });
	}
	return framePoints(pts, TEA_DIR, 44, { minDist: 3.2, margin: 0.15 });
}

/** 구도가 바뀌면 부드럽게 옮겨 가고, 가만히 있을 때도 아주 조금 흔들린다. 말하는 사람이 바뀌면 바로 끊어 넘긴다 */
export class CameraRig {
	private pos = new THREE.Vector3();
	private look = new THREE.Vector3();
	private fov = 40;
	private key = '';
	private ending = new Map<string, ShotDef | null>();

	private target(w: World): { key: string; shot: ShotDef } {
		const focus = w.focus;
		if (w.camera === 'meeting' && focus?.[0]) {
			const s = speakerShot(w, focus[0]);
			if (s) return { key: `focus:${focus[0]}`, shot: s };
		}
		if (focus && (w.camera === 'tea' || w.camera === 'counter')) {
			// 앉아 있는 사람들이니 한 번만 계산한다
			const key = `${w.camera}:${focus.join(',')}`;
			if (!this.ending.has(key)) this.ending.set(key, groupShot(w, focus, w.camera));
			const s = this.ending.get(key);
			if (s) return { key, shot: s };
		}
		return { key: w.camera, shot: SHOTS[w.camera] };
	}

	update(camera: THREE.PerspectiveCamera, w: World, dt: number, time: number) {
		const { key, shot: s } = this.target(w);
		const tp = new THREE.Vector3(...s.pos);
		const tl = new THREE.Vector3(...s.look);
		// 처음이거나 말하는 사람 사이를 넘길 때는 컷
		// 엔딩에서 자리마다 잡는 구도끼리도 컷으로 넘긴다 (방을 가로지르며 쓸고 가지 않게)
		// 엔딩 전체 구도로 들어가고 나올 때도 컷 (화면 전환 직후, 가게 지붕을 뚫고 지나가지 않게)
		const group = (k: string) => k.startsWith('tea:') || k.startsWith('counter:') || k === 'cafe';
		const cut =
			!this.key ||
			(key !== this.key && ((key.startsWith('focus:') && this.key.startsWith('focus:')) || group(key)));
		this.key = key;
		if (cut) {
			this.pos.copy(tp);
			this.look.copy(tl);
			this.fov = s.fov;
		}
		// 약 1.2초에 걸쳐 따라간다
		const k = 1 - Math.exp(-dt * 2.6);
		this.pos.lerp(tp, k);
		this.look.lerp(tl, k);
		this.fov += (s.fov - this.fov) * k;
		const sway = new THREE.Vector3(Math.sin(time * 0.31) * 0.05, Math.sin(time * 0.23 + 1) * 0.04, 0);
		camera.position.copy(this.pos).add(sway);
		camera.lookAt(this.look);
		if (Math.abs(camera.fov - this.fov) > 1e-3) {
			camera.fov = this.fov;
			camera.updateProjectionMatrix();
		}
	}
}
