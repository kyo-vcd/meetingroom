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

export interface CoupleTable {
	id: string;
	center: V2;
	/** [왼쪽 자리(남), 오른쪽 자리(여)] */
	seats: [string, string];
}

export interface StageLayout {
	room: { x0: number; x1: number; z0: number; z1: number };
	nodes: Map<string, { p: V2; links: Set<string> }>;
	seats: Map<string, Seat>;
	meeting: { male: string[]; female: string[]; table: { x: number; z0: number; z1: number; width: number } };
	coupleTables: CoupleTable[];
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
/** 커플석은 V자로 놓는다: 양옆 둘은 통로 가까이, 가운데 하나는 창가 안쪽 */
export const COUPLE_TABLES = [
	{ x: -1.3, z: -3.15 },
	{ x: 0, z: -4.25 },
	{ x: 1.3, z: -3.15 },
] as const;
/** 가운데 창가 자리로 들어가는 길 (양옆 탁자 사이) */
const CENTER_LANE_X = 0;
const STOOL_Z = 3.7;
const STOOL_X = [-0.62, -0.07, 0.48, 1.03, 1.58, 2.13] as const;

export function buildStage(): StageLayout {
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

	// 미팅 테이블: 남자는 왼쪽(+x를 봄), 여자는 오른쪽(−x를 봄)
	const meeting = { male: [] as string[], female: [] as string[] };
	MEETING_Z.forEach((z, i) => {
		for (const side of ['male', 'female'] as const) {
			const sx = side === 'male' ? -1 : 1;
			const id = `meet:${side}:${i}`;
			const seatX = sx * 0.95;
			const standX = sx * 0.82;
			const stand = add(`${id}:stand`, standX, z);
			const entry = add(`${id}:entry`, standX, z + 0.5);
			link(stand, entry);
			const proj = onAisle(side === 'male' ? 'left' : 'right', `${id}:aisle`, side === 'male' ? AISLE.left : AISLE.right, z + 0.5);
			link(entry, proj);
			seats.set(id, {
				id,
				kind: 'chair',
				seat: { x: seatX, z },
				standNode: stand,
				yaw: side === 'male' ? Math.PI / 2 : -Math.PI / 2,
				height: CHAIR_HEIGHT,
			});
			meeting[side].push(id);
		}
	});

	// 창가 커플석
	const coupleTables: CoupleTable[] = COUPLE_TABLES.map(({ x: tx, z: tz }, ti) => {
		const ids: string[] = [];
		// 창가 안쪽 탁자는 양옆 탁자 사이 길로 들어간다
		const inner = tz < AISLE.back - 1.2;
		let lane: string | null = null;
		if (inner) {
			lane = add(`tea:${ti}:lane`, CENTER_LANE_X, tz + 0.45);
			const top = onAisle('back', 'C:back', CENTER_LANE_X, AISLE.back);
			link(lane, top);
		}
		for (const sx of [-1, 1]) {
			const id = `tea:${ti}:${sx < 0 ? 'L' : 'R'}`;
			const seatX = tx + sx * 0.62;
			const standX = tx + sx * 0.5;
			const stand = add(`${id}:stand`, standX, tz);
			const entry = add(`${id}:entry`, standX, tz + 0.45);
			link(stand, entry);
			if (lane) link(entry, lane);
			else link(entry, onAisle('back', `${id}:aisle`, standX, AISLE.back));
			seats.set(id, {
				id,
				kind: 'chair',
				seat: { x: seatX, z: tz },
				standNode: stand,
				yaw: sx < 0 ? Math.PI / 2 : -Math.PI / 2,
				height: CHAIR_HEIGHT,
			});
			ids.push(id);
		}
		return { id: `tea:${ti}`, center: { x: tx, z: tz }, seats: [ids[0]!, ids[1]!] };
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
		coupleTables,
		stools,
		counter: { x0: -0.95, x1: 2.45, z0: 4.1, z1: 4.5, height: 0.62 },
		deliverySpots,
		outsideNode: outside,
		doorNode: door,
		window: { x: 0, z: ROOM.z0 },
	};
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
