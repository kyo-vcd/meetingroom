import { describe, expect, it } from 'vitest';
import { presetScript } from '../src/presets';
import { resolveOutcome } from '../src/script';
import { stoolsFor } from '../src/engine';

describe('resolveOutcome', () => {
	it('서로 고른 경우만 커플이 된다', () => {
		const o = resolveOutcome(presetScript('two', 1));
		expect(o.couples).toEqual([
			['doyun', 'sua'],
			['taeo', 'jia'],
		]);
		expect(o.solos).toEqual(['seojun', 'harin']);
	});

	it('한 명에게 몰리면 그 사람이 고른 한 명만 커플이 된다', () => {
		const o = resolveOutcome(presetScript('rush', 1));
		expect(o.couples).toEqual([['taeo', 'sua']]);
		expect(o.received.sua).toEqual(['doyun', 'seojun', 'taeo']);
		expect(o.solos).toHaveLength(4);
	});

	it('엇갈리면 전원 솔로다', () => {
		const o = resolveOutcome(presetScript('none', 1));
		expect(o.couples).toEqual([]);
		expect(o.solos).toHaveLength(6);
	});
});

describe('stoolsFor', () => {
	it('솔로가 적으면 한 칸씩 띄워 앉는다', () => {
		expect(stoolsFor(2)).toEqual([1, 3]);
		expect(stoolsFor(3)).toEqual([1, 3, 5]);
		expect(stoolsFor(6)).toEqual([0, 1, 2, 3, 4, 5]);
	});
});
