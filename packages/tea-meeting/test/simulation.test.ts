import { describe, expect, it } from 'vitest';
import { PHASES, Simulation } from '../src/engine';
import { presetScript, SCENARIOS, type ScenarioKey } from '../src/presets';

const scenarios = Object.keys(SCENARIOS) as ScenarioKey[];
const seeds = [1, 7, 42];

describe.each(scenarios)('시나리오 %s', (key) => {
	it.each(seeds)('씨앗 %i: 끝까지 돌고 체크리스트를 어기지 않는다', (seed) => {
		const sim = new Simulation(presetScript(key, seed)).runToEnd();
		const w = sim.world;
		expect(w.finished).toBe(true);

		// 단계가 순서대로 지나갔다
		const phases = w.events.filter((e) => e.type === 'phase').map((e) => e.phase);
		expect(phases).toEqual(PHASES);

		// 커플은 커플석에, 솔로는 스툴에 앉아 있다
		for (const [m, f] of w.outcome.couples) {
			for (const id of [m, f]) {
				const ch = w.ch(id);
				expect(ch.seated, `${id} seated`).toBe(true);
				expect(ch.seat!.id.startsWith('tea:'), `${id} at tea table`).toBe(true);
			}
			expect(w.ch(m).seat!.id.slice(0, 5)).toBe(w.ch(f).seat!.id.slice(0, 5));
		}
		for (const id of w.outcome.solos) {
			expect(w.ch(id).seat?.kind, `${id} on stool`).toBe('stool');
			expect(w.ch(id).seated).toBe(true);
		}
		expect(w.props.bowls).toHaveLength(w.outcome.solos.length);
		expect(w.ch('delivery').visible).toBe(false);

		// 한 판 길이: 2~4분
		expect(w.time).toBeGreaterThan(100);
		expect(w.time).toBeLessThan(240);

		const v = sim.checker.violations;
		expect(v.map((x) => `${x.t.toFixed(2)} ${x.rule} ${x.ids.join(',')} ${x.detail}`)).toEqual([]);
	});
});

describe('결정성', () => {
	it('같은 씨앗이면 같은 연출이 나온다', () => {
		const a = new Simulation(presetScript('two', 5)).runToEnd().world;
		const b = new Simulation(presetScript('two', 5)).runToEnd().world;
		const snap = (w: typeof a) => w.ids.map((id) => [w.ch(id).pos.x.toFixed(6), w.ch(id).pos.z.toFixed(6), w.ch(id).headYaw.toFixed(6)].join(','));
		expect(snap(a)).toEqual(snap(b));
		expect(a.events.length).toBe(b.events.length);
	});

	it('씨앗이 다르면 입장 순서가 달라진다', () => {
		const order = (seed: number) =>
			new Simulation(presetScript('two', seed))
				.runToEnd()
				.world.events.filter((e) => e.type === 'enter')
				.map((e) => e.id)
				.join();
		expect(order(1)).not.toBe(order(2));
	});
});
