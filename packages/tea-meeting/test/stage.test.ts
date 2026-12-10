import { describe, expect, it } from 'vitest';
import { buildStage, findPath } from '../src/stage/layout';

describe('stage', () => {
	const stage = buildStage();

	it('입구에서 모든 자리까지 길이 있다', () => {
		for (const seat of stage.seats.values()) {
			const path = findPath(stage, stage.outsideNode, seat.standNode);
			expect(path.length).toBeGreaterThan(2);
		}
	});

	it('미팅 자리에서 커플석과 스툴까지 길이 있다', () => {
		for (const from of [...stage.meeting.male, ...stage.meeting.female]) {
			const a = stage.seats.get(from)!.standNode;
			for (const t of stage.coupleTables) for (const s of t.seats) expect(findPath(stage, a, stage.seats.get(s)!.standNode).length).toBeGreaterThan(1);
			for (const s of stage.stools) expect(findPath(stage, a, stage.seats.get(s)!.standNode).length).toBeGreaterThan(1);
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
