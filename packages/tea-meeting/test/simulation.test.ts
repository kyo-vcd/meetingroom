import { describe, expect, it } from 'vitest';
import { PHASES, Simulation } from '../src/engine';
import { presetScript, SCENARIOS, type ScenarioKey } from '../src/presets';

const scenarios = Object.keys(SCENARIOS) as ScenarioKey[];
/** 4팀은 씨앗 셋, 2·3팀은 하나씩 */
const cases = scenarios.flatMap((key) => [
	...[1, 7, 42].map((seed) => [key, 4, seed] as const),
	[key, 3, 1] as const,
	[key, 2, 1] as const,
]);

describe.each(cases)('시나리오 %s · %i팀 · 씨앗 %i', (key, teams, seed) => {
	it('끝까지 돌고 체크리스트를 어기지 않는다', () => {
		const sim = new Simulation(presetScript(key, seed, teams)).runToEnd();
		const w = sim.world;
		expect(w.finished).toBe(true);

		// 단계가 순서대로 지나갔다
		const phases = w.events.filter((e) => e.type === 'phase').map((e) => e.phase);
		expect(phases).toEqual(PHASES);

		// 매칭된 사람들은 한 탁자에, 솔로는 스툴에 앉아 있다
		for (const g of w.outcome.groups) {
			const table = w.ch(g.host).seat!.id.split(':').slice(0, 2).join(':');
			for (const id of [g.host, ...g.guests]) {
				const ch = w.ch(id);
				expect(ch.seated, `${id} seated`).toBe(true);
				expect(ch.seat!.id.startsWith(`${table}:`), `${id} at ${table}`).toBe(true);
			}
		}
		for (const id of w.outcome.solos) {
			expect(w.ch(id).seat?.kind, `${id} on stool`).toBe('stool');
			expect(w.ch(id).seated).toBe(true);
		}
		expect(w.props.bowls).toHaveLength(w.outcome.solos.length);
		// 배달원은 없다: 짜장면은 화면이 밝아질 때 카운터에 놓여 있다
		expect(w.get('delivery')).toBeUndefined();
		for (const b of w.props.bowls) expect(w.outcome.solos.some((id) => w.ch(id).seat?.id === b.stool)).toBe(true);
		// 화면이 전환되고 찻자리와 가게가 보인다
		expect(w.ui.cafe).toBe(true);
		expect(w.ui.transition).toBe(null);

		// 한 판 길이: 1분 20초~4분 (2팀이 가장 짧다)
		expect(w.time).toBeGreaterThan(80);
		expect(w.time).toBeLessThan(240);

		const v = sim.checker.violations;
		expect(v.map((x) => `${x.t.toFixed(2)} ${x.rule} ${x.ids.join(',')} ${x.detail}`)).toEqual([]);
	});
});

describe('결정성', () => {
	it('같은 씨앗이면 같은 연출이 나온다', () => {
		const a = new Simulation(presetScript('pair', 5)).runToEnd().world;
		const b = new Simulation(presetScript('pair', 5)).runToEnd().world;
		const snap = (w: typeof a) => w.ids.map((id) => [w.ch(id).pos.x.toFixed(6), w.ch(id).pos.z.toFixed(6), w.ch(id).headYaw.toFixed(6)].join(','));
		expect(snap(a)).toEqual(snap(b));
		expect(a.events.length).toBe(b.events.length);
	});

	it('씨앗이 다르면 입장 순서가 달라진다', () => {
		const order = (seed: number) =>
			new Simulation(presetScript('pair', seed))
				.runToEnd()
				.world.events.filter((e) => e.type === 'enter')
				.map((e) => e.id)
				.join();
		expect(order(1)).not.toBe(order(2));
	});
});
