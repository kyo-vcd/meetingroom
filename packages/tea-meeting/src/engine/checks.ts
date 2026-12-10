import { angleDiff, dist } from '../motion/math';
import { NECK_YAW_LIMIT, TURN_IN_PLACE_RATE, WALK_TURN_RATE } from './character';
import type { World } from './world';

/** 기획서 9장 "자연스러움 체크리스트" 중 자동으로 확인할 수 있는 것 */
export type Rule = 'teleport' | 'turnRate' | 'neck' | 'freeze' | 'overlap' | 'simultaneousStart';

export interface Violation {
	t: number;
	rule: Rule;
	ids: string[];
	detail: string;
}

/** 순간 이동으로 볼 최대 속도 (m/s): 걷기 최고 속도보다 넉넉히 */
const MAX_SPEED = 1.3;
const FREEZE_LIMIT = 3.2;
const MIN_START_GAP = 0.15;
/** 서 있는 두 사람 사이의 최소 간격. 머리 지름이 0.64쯤이라 이보다 가까우면 겹쳐 보인다 */
const MIN_GAP = 0.45;

export class Checker {
	readonly violations: Violation[] = [];
	private prev = new Map<string, { x: number; z: number; yaw: number; visible: boolean }>();
	private frozen = new Set<string>();
	private overlapping = new Set<string>();
	private starts: { t: number; id: string }[] = [];
	private off: () => void;

	constructor(private readonly w: World) {
		this.off = w.onEvent((e) => {
			if (e.type !== 'walkStart') return;
			const id = e.id as string;
			if (!w.participants.has(id)) return;
			for (const s of this.starts) {
				if (s.id !== id && Math.abs(s.t - e.t) < MIN_START_GAP - 1e-9) {
					this.add('simultaneousStart', [s.id, id], `${(e.t - s.t).toFixed(3)}s apart`);
				}
			}
			this.starts.push({ t: e.t, id });
			this.starts = this.starts.filter((s) => e.t - s.t < 1);
		});
	}

	dispose() {
		this.off();
	}

	private add(rule: Rule, ids: string[], detail: string) {
		this.violations.push({ t: this.w.time, rule, ids, detail });
	}

	/** world.step 다음에 부른다 */
	afterStep(dt: number) {
		const w = this.w;
		for (const ch of w.characters()) {
			const p = ch.worldPos();
			const prev = this.prev.get(ch.id);
			if (prev && prev.visible && ch.visible) {
				const d = Math.hypot(p.x - prev.x, p.z - prev.z);
				if (d > MAX_SPEED * dt + 1e-4) this.add('teleport', [ch.id], `${(d / dt).toFixed(2)} m/s`);
				const turn = Math.abs(angleDiff(prev.yaw, ch.yaw));
				if (turn > Math.max(WALK_TURN_RATE, TURN_IN_PLACE_RATE) * dt * 1.05 + 1e-4) this.add('turnRate', [ch.id], `${(turn / dt).toFixed(2)} rad/s`);
			}
			this.prev.set(ch.id, { x: p.x, z: p.z, yaw: ch.yaw, visible: ch.visible });

			if (Math.abs(ch.headYaw) > NECK_YAW_LIMIT + 0.02) this.add('neck', [ch.id], ch.headYaw.toFixed(2));

			if (ch.visible && !ch.npc && w.phase !== 'done') {
				const still = w.time - ch.lastActivity;
				if (still > FREEZE_LIMIT && !this.frozen.has(ch.id)) {
					this.frozen.add(ch.id);
					this.add('freeze', [ch.id], `${still.toFixed(1)}s without any movement`);
				} else if (still <= FREEZE_LIMIT) {
					this.frozen.delete(ch.id);
				}
			}
		}

		const active = [...w.characters()].filter((c) => c.visible && c.sitBlend === 0 && c.seat === null);
		for (let i = 0; i < active.length; i++) {
			for (let j = i + 1; j < active.length; j++) {
				const a = active[i]!;
				const b = active[j]!;
				const key = `${a.id}|${b.id}`;
				const d = dist(a.worldPos(), b.worldPos());
				if (d < MIN_GAP) {
					if (!this.overlapping.has(key)) {
						this.overlapping.add(key);
						this.add('overlap', [a.id, b.id], `${d.toFixed(2)} m apart`);
					}
				} else {
					this.overlapping.delete(key);
				}
			}
		}
	}
}
