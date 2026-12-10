import type { V2 } from '../stage/layout';

/** 꺾은선 위를 거리(s)로 따라가는 길 */
export class PathFollower {
	readonly points: V2[];
	private readonly cum: number[];
	readonly length: number;

	constructor(points: V2[]) {
		if (points.length === 0) throw new Error('empty path');
		this.points = points;
		this.cum = [0];
		for (let i = 1; i < points.length; i++) {
			const a = points[i - 1]!;
			const b = points[i]!;
			this.cum.push(this.cum[i - 1]! + Math.hypot(b.x - a.x, b.z - a.z));
		}
		this.length = this.cum[this.cum.length - 1]!;
	}

	private segment(s: number): number {
		let i = 1;
		while (i < this.cum.length - 1 && this.cum[i]! < s) i++;
		return i;
	}

	pointAt(s: number): V2 {
		if (this.points.length === 1 || s <= 0) return { ...this.points[0]! };
		if (s >= this.length) return { ...this.points[this.points.length - 1]! };
		const i = this.segment(s);
		const a = this.points[i - 1]!;
		const b = this.points[i]!;
		const len = this.cum[i]! - this.cum[i - 1]!;
		const t = len > 0 ? (s - this.cum[i - 1]!) / len : 0;
		return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
	}

	/** s 지점에서 앞으로 lookAhead만큼 간 곳을 향하는 방향 (부드러운 방향 전환용) */
	directionAt(s: number, lookAhead = 0.25): V2 {
		const a = this.pointAt(Math.max(0, s - 0.02));
		const b = this.pointAt(Math.min(this.length, s + lookAhead));
		const dx = b.x - a.x;
		const dz = b.z - a.z;
		const len = Math.hypot(dx, dz);
		if (len < 1e-6) {
			const n = this.points.length;
			if (n < 2) return { x: 0, z: 1 };
			const p = this.points[n - 2]!;
			const q = this.points[n - 1]!;
			const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
			return { x: (q.x - p.x) / l, z: (q.z - p.z) / l };
		}
		return { x: dx / len, z: dz / len };
	}
}
