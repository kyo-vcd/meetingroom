import { describe, expect, it } from 'vitest';
import { presetScript } from '../src/presets';
import { rankFor, resolveOutcome } from '../src/script';
import { stoolsFor } from '../src/engine';

describe('resolveOutcome (사주 점수로 매칭)', () => {
	it('오른쪽 사람은 저마다 점수가 가장 높은 왼쪽 사람에게 간다 (4팀)', () => {
		const o = resolveOutcome(presetScript('spread', 1));
		expect(o.groups).toEqual([
			{ host: 'doyun', guests: ['sua'] },
			{ host: 'seojun', guests: ['harin'] },
			{ host: 'taeo', guests: ['jia'] },
			{ host: 'minho', guests: ['yuna'] },
		]);
		expect(o.solos).toEqual([]);
	});

	it('한 사람에게 둘이 몰리면 한 탁자에 앉고, 점수 높은 순으로 줄 선다', () => {
		const o = resolveOutcome(presetScript('pair', 1));
		expect(o.groups).toEqual([
			{ host: 'seojun', guests: ['harin'] },
			{ host: 'taeo', guests: ['jia', 'sua'] },
			{ host: 'minho', guests: ['yuna'] },
		]);
		expect(o.solos).toEqual(['doyun']);
	});

	it('둘씩 두 탁자', () => {
		const o = resolveOutcome(presetScript('split', 1));
		expect(o.groups).toEqual([
			{ host: 'taeo', guests: ['jia', 'sua'] },
			{ host: 'minho', guests: ['yuna', 'harin'] },
		]);
		expect(o.solos).toEqual(['doyun', 'seojun']);
	});

	it('네 명이 모두 한 사람에게 매칭될 수 있고, 짜장면은 많아야 셋', () => {
		const o = resolveOutcome(presetScript('all', 1));
		expect(o.groups).toEqual([{ host: 'taeo', guests: ['jia', 'yuna', 'sua', 'harin'] }]);
		expect(o.solos).toEqual(['doyun', 'seojun', 'minho']);
		expect(o.matchOf).toEqual({ jia: 'taeo', harin: 'taeo', sua: 'taeo', yuna: 'taeo' });
	});

	it('2팀, 3팀은 양쪽 앞에서부터 그 수만큼', () => {
		const three = presetScript('spread', 1, 3);
		expect(three.participants.map((p) => p.id)).toEqual(['doyun', 'seojun', 'taeo', 'jia', 'harin', 'sua']);
		expect(resolveOutcome(three).groups).toEqual([
			{ host: 'doyun', guests: ['sua'] },
			{ host: 'seojun', guests: ['harin'] },
			{ host: 'taeo', guests: ['jia'] },
		]);
		const two = presetScript('spread', 1, 2);
		expect(two.participants.map((p) => p.id)).toEqual(['doyun', 'seojun', 'jia', 'harin']);
		expect(resolveOutcome(two).groups).toEqual([
			{ host: 'doyun', guests: ['jia'] },
			{ host: 'seojun', guests: ['harin'] },
		]);
	});

	it('점수가 같으면 참가 순서가 앞선 사람', () => {
		const s = presetScript('spread', 1);
		const row = { jia: 80, harin: 80, sua: 80, yuna: 80 };
		const o = resolveOutcome({ ...s, scores: { doyun: row, seojun: row, taeo: row, minho: row } });
		expect(o.groups).toEqual([{ host: 'doyun', guests: ['jia', 'harin', 'sua', 'yuna'] }]);
		expect(rankFor(s, 'harin')).toEqual(['seojun', 'taeo', 'minho', 'doyun']);
	});
});

describe('stoolsFor', () => {
	it('솔로가 둘이면 한 칸 띄우고, 셋이면 나란히, 왼쪽부터 앉는다 (비스듬한 가게의 오른쪽은 화면 밖)', () => {
		expect(stoolsFor(1)).toEqual([1]);
		expect(stoolsFor(2)).toEqual([0, 2]);
		expect(stoolsFor(3)).toEqual([0, 1, 2]);
		expect(stoolsFor(6)).toEqual([0, 1, 2, 3, 4, 5]);
	});
});
