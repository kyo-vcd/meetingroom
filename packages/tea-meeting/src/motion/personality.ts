import type { Personality } from '../script';
import type { Rng } from '../engine/rng';
import { clamp } from './math';

/** 기본 걷기 속도 (m/s). 캐릭터 키가 1 정도라 사람보다 느리다 */
export const BASE_WALK_SPEED = 0.78;
/** 걸음 하나의 길이. 걷기 동작의 재생 속도를 이동 속도에 맞추는 기준 */
export const STRIDE = 0.36;

export type Gait = 'normal' | 'proud' | 'shy' | 'sad';

export function walkSpeed(p: Personality, gait: Gait = defaultGait(p)): number {
	const base = BASE_WALK_SPEED * (0.85 + 0.3 * p.boldness);
	return gait === 'sad' ? base * 0.72 : gait === 'shy' ? base * 0.92 : base;
}

export function defaultGait(p: Personality): Gait {
	if (p.boldness >= 0.7) return 'proud';
	if (p.shyness >= 0.6) return 'shy';
	return 'normal';
}

export function reactionDelay(p: Personality, rng: Rng): number {
	return 0.15 + 0.5 * p.shyness + rng.range(0, 0.2);
}

export function gazeHold(p: Personality): number {
	return clamp(0.8 + 2 * p.boldness - 1 * p.shyness, 0.5, 3);
}

export function avoidGazeChance(p: Personality): number {
	return 0.6 * p.shyness;
}

export function reactionScale(p: Personality): number {
	return 0.5 + 0.5 * p.expressiveness;
}

/** 큰 대기 동작(발 동동, 기지개 등) 사이 간격 */
export function idleInterval(p: Personality, rng: Rng): number {
	return (6 - 4 * p.restlessness) * rng.range(0.7, 1.3);
}

/** 시선을 살짝 옮기는 작은 움직임 사이 간격 (정지 상태가 3초를 넘지 않게) */
export function glanceInterval(p: Personality, rng: Rng): number {
	return (2.4 - 1.0 * p.restlessness) * rng.range(0.6, 1.1);
}
