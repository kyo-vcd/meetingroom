import type { MeetingScript } from '../script';
import { Checker } from './checks';
import { runMeeting } from './phases';
import { World } from './world';

export const FIXED_DT = 1 / 60;

/** 엔진 하나: 세계 + 진행 + 체크. 화면 없이도 돌아간다 */
export class Simulation {
	readonly world: World;
	readonly checker: Checker;
	private acc = 0;

	constructor(script: MeetingScript, opts: { check?: boolean } = {}) {
		this.world = new World(script);
		this.checker = new Checker(this.world);
		if (opts.check === false) this.checker.dispose();
		this.world.spawn(runMeeting(this.world));
	}

	/** 실제 흐른 시간만큼 고정 간격으로 나눠 진행한다 (같은 입력이면 같은 결과) */
	advance(realDt: number) {
		this.acc += Math.min(realDt, 0.25);
		while (this.acc >= FIXED_DT) {
			this.stepOnce();
			this.acc -= FIXED_DT;
		}
	}

	stepOnce() {
		this.world.step(FIXED_DT);
		this.checker.afterStep(FIXED_DT);
	}

	/** 끝날 때까지 돌린다 (테스트용) */
	runToEnd(maxSeconds = 400) {
		while (!this.world.finished && this.world.time < maxSeconds) this.stepOnce();
		return this;
	}
}

export { World, PHASES, DELIVERY_ID, type Phase, type Shot, type Arrow, type Burst } from './world';
export { Character, HEAD_HEIGHT, HIP_HEIGHT } from './character';
export { Checker, type Violation, type Rule } from './checks';
export { stoolsFor } from './phases';
export { Rng } from './rng';
export * from './vocab';
