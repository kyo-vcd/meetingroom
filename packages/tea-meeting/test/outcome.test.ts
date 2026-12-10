import { describe, expect, it } from 'vitest';
import { presetScript } from '../src/presets';
import { rankFor, resolveOutcome } from '../src/script';
import { stoolsFor } from '../src/engine';

describe('resolveOutcome (사주 점수로 매칭)', () => {
	it('오른쪽 사람은 저마다 점수가 가장 높은 왼쪽 사람에게 간다', () => {
		const o = resolveOutcome(presetScript('spread', 1));
		expect(o.groups).toEqual([
			{ host: 'doyun', guests: ['sua'] },
			{ host: 'seojun', guests: ['harin'] },
			{ host: 'taeo', guests: ['jia'] },
		]);
		expect(o.solos).toEqual([]);
	});

	it('한 사람에게 둘이 몰리면 한 탁자에 앉고, 점수 높은 순으로 줄 선다', () => {
		const o = resolveOutcome(presetScript('pair', 1));
		expect(o.groups).toEqual([
			{ host: 'seojun', guests: ['harin'] },
			{ host: 'taeo', guests: ['jia', 'sua'] },
		]);
		expect(o.solos).toEqual(['doyun']);
	});

	it('세 명이 모두 한 사람에게 매칭될 수 있다', () => {
		const o = resolveOutcome(presetScript('all', 1));
		expect(o.groups).toEqual([{ host: 'taeo', guests: ['jia', 'sua', 'harin'] }]);
		expect(o.solos).toEqual(['doyun', 'seojun']);
		expect(o.matchOf).toEqual({ jia: 'taeo', harin: 'taeo', sua: 'taeo' });
	});

	it('기준 점수보다 낮으면 매칭하지 않는다', () => {
		const o = resolveOutcome(presetScript('cut', 1));
		expect(o.groups.map((g) => g.host)).toEqual(['doyun', 'taeo']);
		expect(o.solos).toEqual(['seojun', 'harin']);
	});

	it('점수가 같으면 참가 순서가 앞선 사람', () => {
		const s = presetScript('spread', 1);
		const o = resolveOutcome({ ...s, scores: { doyun: { jia: 80, harin: 80, sua: 80 }, seojun: { jia: 80, harin: 80, sua: 80 }, taeo: { jia: 80, harin: 80, sua: 80 } } });
		expect(o.groups).toEqual([{ host: 'doyun', guests: ['jia', 'harin', 'sua'] }]);
		expect(rankFor(s, 'harin')).toEqual(['seojun', 'taeo', 'doyun']);
	});
});

describe('stoolsFor', () => {
	it('솔로가 적으면 한 칸씩 띄워 앉는다', () => {
		expect(stoolsFor(2)).toEqual([1, 3]);
		expect(stoolsFor(3)).toEqual([1, 3, 5]);
		expect(stoolsFor(6)).toEqual([0, 1, 2, 3, 4, 5]);
	});
});
