/**
 * 궁합다방의 좌표. 단위는 미터에 가깝다 (캐릭터 키 약 1).
 * x: 오른쪽 +, z: 화면 아래(카메라 쪽) +, y: 위 +.
 * yaw: 0이면 +z(카메라 쪽)를 보고, π/2면 +x를 본다.
 */

export interface V2 {
	x: number;
	z: number;
}

export type SeatKind = 'chair' | 'stool';

export interface Seat {
	id: string;
	kind: SeatKind;
	/** 앉았을 때 엉덩이 위치 */
	seat: V2;
	/** 앉기 직전에 서는 자리 (길 그래프의 노드) */
	standNode: string;
	/** 앉았을 때 바라보는 방향 */
	yaw: number;
	/** 앉는 면의 높이 */
	height: number;
}

export interface TeaTable {
	id: string;
	center: V2;
	/** 탁자 반지름 */
	radius: number;
	/** 첫 자리는 왼쪽 사람(주최 측), 나머지는 매칭된 오른쪽 사람들 */
	seats: string[];
}

export interface StageLayout {
	room: { x0: number; x1: number; z0: number; z1: number };
	nodes: Map<string, { p: V2; links: Set<string> }>;
	seats: Map<string, Seat>;
	meeting: { left: string[]; right: string[]; table: { x: number; z0: number; z1: number; width: number } };
	teaTables: TeaTable[];
	stools: string[];
	counter: { x0: number; x1: number; z0: number; z1: number; height: number };
	/** 배달원이 짜장면을 내려놓는 자리 (스툴마다 하나) */
	deliverySpots: string[];
	outsideNode: string;
	doorNode: string;
	window: V2;
}

export const ROOM = { x0: -2.45, x1: 2.45, z0: -5.0, z1: 5.6 } as const;
export const CHAIR_HEIGHT = 0.3;
export const STOOL_HEIGHT = 0.46;
export const TABLE_HEIGHT = 0.5;

const AISLE = { left: -1.75, right: 1.75, back: -2.5, front: 2.75 } as const;
export const MEETING_Z = [-1.15, -0.15, 0.85] as const;
/** 탁자가 셋이면 V자로 놓는다: 양옆 둘은 통로 가까이, 가운데 하나는 창가 안쪽 */
export const TEA_V = [
	{ x: -1.3, z: -3.15 },
	{ x: 0, z: -4.25 },
	{ x: 1.3, z: -3.15 },
] as const;
/** 가운데 창가 자리로 들어가는 길 (양옆 탁자 사이) */
const CENTER_LANE_X = 0;
const STOOL_Z = 3.7;
const STOOL_X = [-0.62, -0.07, 0.48, 1.03, 1.58, 2.13] as const;

/**
 * groupSizes: 탁자마다 앉을 오른쪽 사람 수 (왼쪽 사람은 탁자마다 한 명).
 * 탁자 수와 크기가 매칭 결과에 따라 달라진다.
 */
export function buildStage(groupSizes: number[] = [1, 1, 1]): StageLayout {
	const nodes: StageLayout['nodes'] = new Map();
	const seats: StageLayout['seats'] = new Map();
	const add = (id: string, x: number, z: number) => {
		nodes.set(id, { p: { x, z }, links: new Set() });
		return id;
	};
	const link = (a: string, b: string) => {
		nodes.get(a)!.links.add(b);
		nodes.get(b)!.links.add(a);
	};
	/** 통로 위의 점들. 마지막에 좌표 순으로 이어 준다 */
	const aisles: Record<'left' | 'right' | 'back' | 'front' | 'strip', string[]> = {
		left: [],
		right: [],
		back: [],
		front: [],
		strip: [],
	};
	const onAisle = (aisle: keyof typeof aisles, id: string, x: number, z: number) => {
		if (!nodes.has(id)) add(id, x, z);
		aisles[aisle].push(id);
		return id;
	};

	// 통로의 교차점
	const lb = onAisle('left', 'L:back', AISLE.left, AISLE.back);
	aisles.back.push(lb);
	const lf = onAisle('left', 'L:front', AISLE.left, AISLE.front);
	aisles.front.push(lf);
	const rb = onAisle('right', 'R:back', AISLE.right, AISLE.back);
	aisles.back.push(rb);
	const rf = onAisle('right', 'R:front', AISLE.right, AISLE.front);
	aisles.front.push(rf);
	onAisle('back', 'C:back', 0, AISLE.back);
	onAisle('front', 'C:front', 0, AISLE.front);

	// 입구: 바깥 → 문 → 왼쪽 통로 아래 끝
	const outside = add('outside', -3.2, 4.3);
	const door = add('door', -2.2, 4.3);
	const ldoor = onAisle('left', 'L:door', AISLE.left, 4.3);
	link(outside, door);
	link(door, ldoor);

	// 미팅 테이블: 주최 측은 왼쪽(+x를 봄), 상대는 오른쪽(−x를 봄)
	const meeting = { left: [] as string[], right: [] as string[] };
	MEETING_Z.forEach((z, i) => {
		for (const side of ['left', 'right'] as const) {
			const sx = side === 'left' ? -1 : 1;
			const id = `meet:${side}:${i}`;
			const seatX = sx * 0.95;
			const standX = sx * 0.82;
			const stand = add(`${id}:stand`, standX, z);
			const entry = add(`${id}:entry`, standX, z + 0.5);
			link(stand, entry);
			const proj = onAisle(side, `${id}:aisle`, side === 'left' ? AISLE.left : AISLE.right, z + 0.5);
			link(entry, proj);
			seats.set(id, {
				id,
				kind: 'chair',
				seat: { x: seatX, z },
				standNode: stand,
				yaw: side === 'left' ? Math.PI / 2 : -Math.PI / 2,
				height: CHAIR_HEIGHT,
			});
			meeting[side].push(id);
		}
	});

	// 창가 찻자리
	const placed = teaPlacement(groupSizes);
	const teaTables: TeaTable[] = placed.map(({ x: tx, z: tz, guests }, ti) => {
		const ids: string[] = [];
		const n = guests + 1;
		const seatR = n >= 4 ? 0.66 : 0.62;
		const radius = n >= 4 ? 0.46 : 0.42;
		// 창가 안쪽 탁자는 양옆 탁자 사이 길로 들어간다
		const inner = placed.length === 3 && tz < AISLE.back - 1.2;
		let lane: string | null = null;
		if (inner) {
			lane = add(`tea:${ti}:lane`, CENTER_LANE_X, tz + 0.45);
			const top = onAisle('back', 'C:back', CENTER_LANE_X, AISLE.back);
			link(lane, top);
		}
		// 자리 각도: 0은 오른쪽(+x), 90은 안쪽(창가). 첫 자리는 왼쪽(180)
		const angles = n === 2 ? [180, 0] : n === 3 ? [180, 0, 90] : [180, 0, 60, 120];
		angles.forEach((deg, k) => {
			const th = (deg * Math.PI) / 180;
			const dx = Math.cos(th);
			const dz = -Math.sin(th);
			const id = `tea:${ti}:${k}`;
			const seat = { x: tx + dx * seatR, z: tz + dz * seatR };
			const stand = add(`${id}:stand`, tx + dx * (seatR - 0.12), tz + dz * (seatR - 0.12));
			if (deg === 0 || deg === 180) {
				// 옆자리: 앞쪽(통로 쪽)에서 들어온다
				const entry = add(`${id}:entry`, tx + dx * (seatR - 0.12), tz + 0.45);
				link(stand, entry);
				if (lane) link(entry, lane);
				else link(entry, onAisle('back', `${id}:aisle`, tx + dx * (seatR - 0.12), AISLE.back));
			} else {
				// 안쪽 자리: 옆자리 뒤로 돌아 들어온다. 가운데 탁자는 자기 쪽, 옆 탁자는 가운데 쪽으로
				const side = tx === 0 ? (dx >= 0 ? 1 : -1) : -Math.sign(tx);
				const ax = tx + side * 1.02;
				const around = add(`${id}:around`, ax, tz - 0.62);
				link(stand, around);
				link(around, onAisle('back', `${id}:aisle`, ax, AISLE.back));
			}
			seats.set(id, {
				id,
				kind: 'chair',
				seat,
				standNode: stand,
				// 탁자 가운데를 본다
				yaw: Math.atan2(-dx, -dz),
				height: CHAIR_HEIGHT,
			});
			ids.push(id);
		});
		return { id: `tea:${ti}`, center: { x: tx, z: tz }, radius, seats: ids };
	});

	// 짜장면 카운터: 스툴에 앉아 카메라 쪽(+z)을 본다. 배달원은 카운터 앞(+z 쪽)에서 내려놓는다
	const stools: string[] = [];
	const deliverySpots: string[] = [];
	const strip0 = add('strip:start', -1.3, 4.95);
	link(ldoor, strip0);
	aisles.strip.push(strip0);
	STOOL_X.forEach((x, i) => {
		const id = `stool:${i}`;
		const stand = add(`${id}:stand`, x, STOOL_Z - 0.42);
		const proj = onAisle('front', `${id}:aisle`, x, AISLE.front);
		link(stand, proj);
		seats.set(id, {
			id,
			kind: 'stool',
			seat: { x, z: STOOL_Z },
			standNode: stand,
			yaw: 0,
			height: STOOL_HEIGHT,
		});
		stools.push(id);
		deliverySpots.push(onAisle('strip', `deliver:${i}`, x, 4.95));
	});

	// 통로마다 좌표 순서로 잇기
	const sortAndLink = (ids: string[], key: 'x' | 'z') => {
		const uniq = [...new Set(ids)].sort((a, b) => nodes.get(a)!.p[key] - nodes.get(b)!.p[key]);
		for (let i = 1; i < uniq.length; i++) link(uniq[i - 1]!, uniq[i]!);
	};
	sortAndLink(aisles.left, 'z');
	sortAndLink(aisles.right, 'z');
	sortAndLink(aisles.back, 'x');
	sortAndLink(aisles.front, 'x');
	sortAndLink(aisles.strip, 'x');

	return {
		room: { ...ROOM },
		nodes,
		seats,
		meeting: { ...meeting, table: { x: 0, z0: -1.8, z1: 1.4, width: 1.15 } },
		teaTables,
		stools,
		counter: { x0: -0.95, x1: 2.45, z0: 4.1, z1: 4.5, height: 0.62 },
		deliverySpots,
		outsideNode: outside,
		doorNode: door,
		window: { x: 0, z: ROOM.z0 },
	};
}

/** 무리 수와 크기에 맞춰 탁자 자리를 정한다 */
export function teaPlacement(groupSizes: number[]): { x: number; z: number; guests: number }[] {
	const n = groupSizes.length;
	const zFor = (g: number) => (g >= 2 ? -3.75 : -3.45);
	if (n >= 3) return TEA_V.slice(0, n).map((p, i) => ({ ...p, guests: Math.min(groupSizes[i]!, 1) }));
	if (n === 2) return groupSizes.map((g, i) => ({ x: i === 0 ? -1.2 : 1.2, z: zFor(g), guests: Math.min(g, 3) }));
	if (n === 1) return [{ x: 0, z: zFor(groupSizes[0]!), guests: Math.min(groupSizes[0]!, 3) }];
	return [];
}

/** 노드 사이의 가장 짧은 길 (다익스트라). 노드 좌표 목록을 돌려준다. */
export function findPath(stage: StageLayout, from: string, to: string): V2[] {
	if (from === to) return [stage.nodes.get(from)!.p];
	const dist = new Map<string, number>([[from, 0]]);
	const prev = new Map<string, string>();
	const open = new Set<string>([from]);
	while (open.size > 0) {
		let cur = '';
		let best = Infinity;
		for (const id of open) {
			const d = dist.get(id)!;
			if (d < best) {
				best = d;
				cur = id;
			}
		}
		open.delete(cur);
		if (cur === to) break;
		const node = stage.nodes.get(cur)!;
		for (const nb of node.links) {
			const p = stage.nodes.get(nb)!.p;
			const nd = best + Math.hypot(p.x - node.p.x, p.z - node.p.z);
			if (nd < (dist.get(nb) ?? Infinity)) {
				dist.set(nb, nd);
				prev.set(nb, cur);
				open.add(nb);
			}
		}
	}
	if (!prev.has(to)) throw new Error(`no path ${from} → ${to}`);
	const ids = [to];
	while (ids[0] !== from) ids.unshift(prev.get(ids[0]!)!);
	return ids.map((id) => stage.nodes.get(id)!.p);
}

/** 꺾이는 곳을 둥글게 깎는다 (Chaikin). 양 끝점은 그대로 둔다. */
export function smoothPath(points: V2[], iterations = 2): V2[] {
	let pts = points;
	for (let k = 0; k < iterations; k++) {
		if (pts.length < 3) return pts;
		const out: V2[] = [pts[0]!];
		for (let i = 0; i < pts.length - 1; i++) {
			const a = pts[i]!;
			const b = pts[i + 1]!;
			if (i > 0) out.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 });
			if (i < pts.length - 2) out.push({ x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
		}
		out.push(pts[pts.length - 1]!);
		pts = out;
	}
	return pts;
}
