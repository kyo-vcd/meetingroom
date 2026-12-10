import type { V2 } from '../stage/layout';

export const TAU = Math.PI * 2;

export function clamp(v: number, lo: number, hi: number): number {
	return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

/** −π ~ π로 맞춘 a→b 각도 차 */
export function angleDiff(a: number, b: number): number {
	let d = (b - a) % TAU;
	if (d > Math.PI) d -= TAU;
	if (d < -Math.PI) d += TAU;
	return d;
}

/** 방향 벡터 → yaw (0이면 +z) */
export function yawOf(dx: number, dz: number): number {
	return Math.atan2(dx, dz);
}

export function dist(a: V2, b: V2): number {
	return Math.hypot(a.x - b.x, a.z - b.z);
}

export function smoothstep(t: number): number {
	const x = clamp(t, 0, 1);
	return x * x * (3 - 2 * x);
}

/** 프레임 속도와 무관하게 목표로 다가가는 감쇠 (smoothTime 초쯤 걸림) */
export function damp(current: number, target: number, smoothTime: number, dt: number): number {
	return lerp(current, target, 1 - Math.exp((-dt * 4) / Math.max(smoothTime, 1e-4)));
}

export function dampAngle(current: number, target: number, smoothTime: number, dt: number): number {
	return current + angleDiff(current, target) * (1 - Math.exp((-dt * 4) / Math.max(smoothTime, 1e-4)));
}

/** 최대 속도를 넘지 않게 각도를 돌린다 */
export function turnToward(current: number, target: number, maxRate: number, dt: number): number {
	const d = angleDiff(current, target);
	const step = maxRate * dt;
	return Math.abs(d) <= step ? target : current + Math.sign(d) * step;
}
