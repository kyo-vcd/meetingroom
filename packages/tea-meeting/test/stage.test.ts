import { describe, expect, it } from 'vitest';
import { buildStage, findPath } from '../src/stage/layout';

const LAYOUTS = [[1, 1, 1], [1, 2], [2, 1], [3], [2], [1, 1], [1], []];

describe.each(LAYOUTS.map((l) => [l.join('+') || '없음', l] as const))('찻자리 %s', (_, sizes) => {
	const stage = buildStage([...sizes]);

	it('탁자마다 왼쪽 한 명과 오른쪽 사람 수만큼 자리가 있다', () => {
		expect(stage.teaTables.map((t) => t.seats.length - 1)).toEqual(sizes);
	});

	it('창가 탁자는 시안처럼 늘 셋이 한 줄로 놓인다 (빈 탁자 포함)', () => {
		const all = [...stage.teaTables.map((t) => t.center), ...stage.spareTables];
		expect(all).toHaveLength(3);
		expect(new Set(all.map((c) => c.z)).size).toBe(1);
		expect(all.map((c) => c.x).sort((a, b) => a - b)).toEqual([-1.62, 0, 1.62]);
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
});
