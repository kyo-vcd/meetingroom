import { describe, expect, it } from 'vitest';
import { buildStage, findPath } from '../src/stage/layout';

const LAYOUTS = [
	[1, 1, 1, 1],
	[2, 1, 1],
	[1, 2, 1],
	[1, 1, 2],
	[3, 1],
	[1, 3],
	[2, 2],
	[4],
	[1, 1, 1],
	[1, 2],
	[2, 1],
	[3],
	[2],
	[1, 1],
	[1],
	[],
];

describe.each(LAYOUTS.map((l) => [l.join('+') || '없음', l] as const))('찻자리 %s', (_, sizes) => {
	// 미팅 의자는 가장 많은 4팀 기준
	const stage = buildStage([...sizes], 4);

	it('탁자마다 왼쪽 한 명과 오른쪽 사람 수만큼 자리가 있다', () => {
		expect(stage.teaTables.map((t) => t.seats.length - 1)).toEqual(sizes);
	});

	it('찻자리 탁자는 빈 것까지 늘 넷: 무리가 넷이면 앞뒤로 엇갈리고, 아니면 양옆은 앞, 가운데는 뒤, 오른쪽 뒤에 하나 더', () => {
		const all = [...stage.teaTables.map((t) => t.center), ...stage.spareTables].sort((a, b) => a.x - b.x);
		if (sizes.length === 4) {
			expect(all.map((c) => c.x)).toEqual([-1.8, -0.7, 0.4, 1.45]);
			expect(all[0]!.z).toBe(all[2]!.z);
			expect(all[1]!.z).toBe(all[3]!.z);
			expect(all[1]!.z).toBeLessThan(all[0]!.z);
			return;
		}
		expect(all).toHaveLength(4);
		expect(all.map((c) => c.x)).toEqual([-1.55, -0.3, 0.95, 1.6]);
		expect(all[0]!.z).toBe(all[2]!.z);
		expect(all[1]!.z).toBeLessThan(all[0]!.z);
		expect(all[3]!.z).toBeLessThan(all[1]!.z);
	});

	it('입구에서 모든 자리까지 길이 있다', () => {
		for (const seat of stage.seats.values()) {
			const path = findPath(stage, stage.outsideNode, seat.standNode);
			expect(path.length).toBeGreaterThan(2);
		}
	});

	it('미팅 자리에서 찻자리와 스툴까지 길이 있다', () => {
		for (const from of [...stage.meeting.left, ...stage.meeting.right]) {
			const a = stage.seats.get(from)!.standNode;
			for (const t of stage.teaTables) for (const s of t.seats) expect(findPath(stage, a, stage.seats.get(s)!.standNode).length).toBeGreaterThan(1);
			for (const s of stage.stools) expect(findPath(stage, a, stage.seats.get(s)!.standNode).length).toBeGreaterThan(1);
		}
	});

	it('자리끼리 겹치지 않는다', () => {
		const seats = [...stage.seats.values()];
		for (let i = 0; i < seats.length; i++)
			for (let j = i + 1; j < seats.length; j++) {
				const a = seats[i]!.seat;
				const b = seats[j]!.seat;
				expect(Math.hypot(a.x - b.x, a.z - b.z), `${seats[i]!.id} / ${seats[j]!.id}`).toBeGreaterThan(0.5);
			}
	});

	it('모든 노드가 방 안에 있다 (바깥 노드 제외)', () => {
		for (const [id, n] of stage.nodes) {
			if (id === 'outside') continue;
			expect(n.p.x).toBeGreaterThanOrEqual(stage.room.x0);
			expect(n.p.x).toBeLessThanOrEqual(stage.room.x1);
			expect(n.p.z).toBeGreaterThanOrEqual(stage.room.z0);
			expect(n.p.z).toBeLessThanOrEqual(stage.room.z1);
		}
	});

	it('짜장면 가게는 비스듬히: 오른쪽 스툴일수록 앞(카메라 쪽)으로 나온다', () => {
		const zs = stage.stools.map((id) => stage.seats.get(id)!.seat.z);
		for (let i = 1; i < zs.length; i++) expect(zs[i]!).toBeGreaterThan(zs[i - 1]!);
	});
});

describe.each([2, 3, 4])('미팅 테이블 %i팀', (n) => {
	const stage = buildStage([1], n);
	it('한쪽에 팀 수만큼 의자가 있고, 테이블이 의자를 모두 덮는다', () => {
		expect(stage.meeting.left).toHaveLength(n);
		expect(stage.meeting.right).toHaveLength(n);
		const zs = stage.meeting.left.map((id) => stage.seats.get(id)!.seat.z);
		expect(Math.min(...zs)).toBeGreaterThan(stage.meeting.table.z0);
		expect(Math.max(...zs)).toBeLessThan(stage.meeting.table.z1);
	});
});
