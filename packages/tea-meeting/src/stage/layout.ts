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
	/** 아무도 앉지 않는 찻자리 탁자 (시안처럼 창가 탁자는 늘 셋) */
	spareTables: V2[];
	stools: string[];
	counter: { x0: number; x1: number; z0: number; z1: number; height: number };
	/** 배달원이 짜장면을 내려놓는 자리 (스툴마다 하나) */
	deliverySpots: string[];
	/** 짜장면 그릇이 놓이는 카운터 위 자리 (스툴마다 하나) */
	bowlSpots: V2[];
	/** 짜장면 가게가 돌아간 각 (시안처럼 비스듬히). 가게 안 좌표는 shopToWorld로 옮긴다 */
	shopYaw: number;
	outsideNode: string;
	doorNode: string;
	/** 문 바로 안쪽 (배달원이 마지막에 서 있는 곳) */
	doorInsideNode: string;
	window: V2;
}

export const ROOM = { x0: -2.45, x1: 2.45, z0: -5.0, z1: 5.6 } as const;
export const CHAIR_HEIGHT = 0.3;
export const STOOL_HEIGHT = 0.46;
export const TABLE_HEIGHT = 0.5;

const AISLE = { left: -1.75, right: 1.75, back: -2.5, front: 2.75 } as const;
export const MEETING_Z = [-1.15, -0.15, 0.85] as const;
/**
 * 찻자리 탁자 셋 (시안): 양옆 둘은 앞으로, 가운데 하나는 창가 쪽 뒤로 엇갈려 놓는다.
 * 무리가 둘이면 양옆, 하나면 가운데에 앉는다
 */
export const TEA_SPOTS = [
	{ x: -1.55, z: -3.05 },
	{ x: 0, z: -4.05 },
	{ x: 1.55, z: -3.05 },
] as const;
/** 가운데 탁자에 셋 이상 앉으면 창가 벽에 닿지 않게 앞으로 당긴다 */
const TEA_CENTER_CROWDED_Z = -3.55;
const STOOL_Z = 3.7;
/** 배달원이 다니는 카운터 앞 길 (빈 스툴 앞) */
const STRIP_Z = 5.3;
/**
 * 짜장면 가게는 시안처럼 비스듬히 놓인다: 입구 쪽을 축으로 오른쪽 끝이 앞(카메라 쪽)으로 나온다.
 * 가게 안의 모든 것(카운터, 스툴, 배달 길)은 돌리기 전 좌표로 정하고 이 변환으로 옮긴다.
 */
export const SHOP_PIVOT: V2 = { x: -1.75, z: 4.55 };
export const SHOP_YAW = -0.3;
export function shopToWorld(p: V2): V2 {
	const dx = p.x - SHOP_PIVOT.x;
	const dz = p.z - SHOP_PIVOT.z;
	const c = Math.cos(SHOP_YAW);
	const s = Math.sin(SHOP_YAW);
	return { x: SHOP_PIVOT.x + dx * c + dz * s, z: SHOP_PIVOT.z - dx * s + dz * c };
}
/** 찻자리 양옆 자리가 화면 쪽으로 돌아앉는 각도 */
const TEA_SIDE_YAW = (22 * Math.PI) / 180;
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
	const aisles: Record<'left' | 'right' | 'back' | 'front', string[]> = {
		left: [],
		right: [],
		back: [],
		front: [],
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
		const seatR = n >= 4 ? 0.66 : n === 3 ? 0.62 : 0.57;
		const radius = n >= 4 ? 0.46 : 0.42;
		// 자리 각도: 0은 오른쪽(+x), 90은 안쪽(창가). 첫 자리는 왼쪽(180)
		// 시안처럼 둘은 탁자 앞쪽에 나란히 비스듬히 앉아 화면 쪽을 본다
		const angles = n === 2 ? [195, -15] : n === 3 ? [195, -15, 90] : [195, -15, 60, 120];
		angles.forEach((deg, k) => {
			const th = (deg * Math.PI) / 180;
			const dx = Math.cos(th);
			const dz = -Math.sin(th);
			const id = `tea:${ti}:${k}`;
			const seat = { x: tx + dx * seatR, z: tz + dz * seatR };
			const stand = add(`${id}:stand`, tx + dx * (seatR - 0.12), tz + dz * (seatR - 0.12));
			if (Math.abs(Math.cos(th)) > 0.9) {
				// 옆자리: 앞쪽(통로 쪽)에서 들어온다
				const entry = add(`${id}:entry`, tx + dx * (seatR - 0.12), tz + 0.45);
				link(stand, entry);
				link(entry, onAisle('back', `${id}:aisle`, tx + dx * (seatR - 0.12), AISLE.back));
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
				// 양옆 자리는 탁자 쪽으로 비스듬히 화면을 보고(시안), 안쪽 자리는 탁자 가운데를 본다
				yaw: Math.abs(dx) > 0.9 ? -Math.sign(dx) * TEA_SIDE_YAW : Math.atan2(-dx, -dz),
				height: CHAIR_HEIGHT,
			});
			ids.push(id);
		});
		return { id: `tea:${ti}`, center: { x: tx, z: tz }, radius, seats: ids };
	});
	const spareTables = TEA_SPOTS.filter((p) => !placed.some((q) => q.x === p.x)).map((p) => ({ x: p.x, z: p.z }));

	// 짜장면 카운터: 스툴에 앉아 카메라 쪽을 본다 (가게와 함께 비스듬히). 배달원은 카운터 앞에서 내려놓는다
	const COUNTER = { x0: -0.95, x1: 2.45, z0: 4.1, z1: 4.5, height: 0.62 };
	const stools: string[] = [];
	const deliverySpots: string[] = [];
	const bowlSpots: V2[] = [];
	const addShop = (id: string, x: number, z: number) => {
		const p = shopToWorld({ x, z });
		return add(id, p.x, p.z);
	};
	const strip0 = addShop('strip:start', -1.3, STRIP_Z);
	// 가게 문간 (배달원이 마지막에 서는 곳)
	const shopDoor = addShop('shop:door', AISLE.left, 4.3);
	link(ldoor, shopDoor);
	link(shopDoor, strip0);
	let prevStrip = strip0;
	STOOL_X.forEach((x, i) => {
		const id = `stool:${i}`;
		const stand = addShop(`${id}:stand`, x, STOOL_Z - 0.42);
		const proj = onAisle('front', `${id}:aisle`, x, AISLE.front);
		link(stand, proj);
		seats.set(id, {
			id,
			kind: 'stool',
			seat: shopToWorld({ x, z: STOOL_Z }),
			standNode: stand,
			yaw: SHOP_YAW,
			height: STOOL_HEIGHT,
		});
		stools.push(id);
		const spot = addShop(`deliver:${i}`, x, STRIP_Z);
		link(prevStrip, spot);
		prevStrip = spot;
		deliverySpots.push(spot);
		bowlSpots.push(shopToWorld({ x, z: COUNTER.z0 + 0.12 }));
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

	return {
		room: { ...ROOM },
		nodes,
		seats,
		meeting: { ...meeting, table: { x: 0, z0: -1.8, z1: 1.4, width: 1.15 } },
		teaTables,
		spareTables,
		stools,
		counter: COUNTER,
		deliverySpots,
		bowlSpots,
		shopYaw: SHOP_YAW,
		outsideNode: outside,
		doorNode: door,
		doorInsideNode: shopDoor,
		window: { x: 0, z: ROOM.z0 },
	};
}

/** 무리 수와 크기에 맞춰 탁자 자리를 정한다 */
export function teaPlacement(groupSizes: number[]): { x: number; z: number; guests: number }[] {
	const n = Math.min(groupSizes.length, 3);
	const slots = n === 3 ? [0, 1, 2] : n === 2 ? [0, 2] : n === 1 ? [1] : [];
	return slots.map((k, i) => {
		const guests = Math.max(1, Math.min(groupSizes[i]!, n === 3 ? 1 : 3));
		const spot = TEA_SPOTS[k]!;
		return { x: spot.x, z: k === 1 && guests >= 2 ? TEA_CENTER_CROWDED_Z : spot.z, guests };
	});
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
