import * as THREE from 'three';
import { CHAIR_HEIGHT, SHOP_PIVOT, STOOL_HEIGHT, TABLE_HEIGHT, type Seat, type StageLayout } from '../stage/layout';
import { canvasTexture, flat, FONT, mesh, outlined, toon } from './materials';

/**
 * 마주 보고 앉는 자리는 카메라 쪽(+z)으로 돌려 놓는다 (연극의 '치팅').
 * 엔진은 정면으로 마주 본다고 계산하고, 화면에서만 몸과 의자를 이만큼 돌린다.
 */
export function seatCheat(seat: Seat): number {
	if (seat.kind !== 'chair' || Math.abs(Math.sin(seat.yaw)) < 0.9) return 0;
	const amount = seat.id.startsWith('tea:') ? 0.75 : 0.5;
	return -Math.sign(seat.yaw) * amount;
}

/** 탁자 윗면 높이 (소품을 올려놓는 곳) */
export const TABLE_TOP = TABLE_HEIGHT + 0.035;

/** 가까이 잡을 때만 켜는 묶음 이름 */
export const CLOSEUP_WALLS = 'upperWalls';
export const SHOP_BACK = 'shopBack';
/** 결과 발표 뒤에 보이는 찻자리와 짜장면 가게 */
export const CAFE_SET = 'cafeSet';
/** 차양과 간판: 미팅석을 잡는 구도에서는 앞을 가리므로 끈다 */
export const SHOP_ROOF = 'shopRoof';
/** 미팅 때만 보이는 것 (문 앞 매트, 앞쪽 화분). 엔딩에서는 가게 입구가 따로 생기므로 숨긴다 */
export const MEETING_ONLY = 'meetingOnly';

const WOOD = '#a8693f';
const WOOD_D = '#6e3f24';
const WOOD_L = '#c98a55';
const BEAM = '#5e3520';
const WALL = '#f3e2c2';
const SHOP_RED = '#a8392f';
const WALL_H = 4.2;
const SIDE_H = 1.2;
const DOOR_Z = 4.3;
const DOOR_W = 0.95;
/** 큰 창 (뒷벽) */
const WIN = { x: 2.05, y0: 0.95, y1: 2.45 } as const;

const WINDOW_VIEW_URL = new URL('../assets/window-view.webp', import.meta.url).href;
const KITCHEN_URL = new URL('../assets/kitchen.webp', import.meta.url).href;

const loader = new THREE.TextureLoader();
function imageTexture(url: string): THREE.Texture {
	const t = loader.load(url);
	t.colorSpace = THREE.SRGBColorSpace;
	t.anisotropy = 4;
	return t;
}

/** 다방 한 칸과 짜장면 가게. 배치는 stage/layout.ts의 좌표를 그대로 따른다 */
export function buildRoom(stage: StageLayout): THREE.Group {
	const g = new THREE.Group();
	g.name = 'room';
	const { x0, x1, z0, z1 } = stage.room;
	const w = x1 - x0;
	const d = z1 - z0;
	const cz = (z0 + z1) / 2;

	// 바닥: 붉은 기 도는 나무 마루
	const floorTex = canvasTexture(512, 1024, (c, W, H) => {
		c.fillStyle = '#9c5f34';
		c.fillRect(0, 0, W, H);
		const plank = 52;
		let k = 0;
		for (let x = 0; x < W; x += plank) {
			for (let y = -((x / plank) % 3) * 110; y < H; y += 330) {
				const shade = 0.88 + (((k++ * 37) % 13) / 13) * 0.16;
				c.fillStyle = `rgb(${186 * shade},${116 * shade},${68 * shade})`;
				c.fillRect(x + 2, y + 2, plank - 4, 326);
				// 나뭇결
				c.strokeStyle = `rgba(110,60,30,${0.12 + ((k * 7) % 5) * 0.03})`;
				c.lineWidth = 2;
				for (let s = 0; s < 3; s++) {
					const gx = x + 10 + s * 14 + ((k * 5) % 7);
					c.beginPath();
					c.moveTo(gx, y + 10);
					c.bezierCurveTo(gx + 6, y + 110, gx - 6, y + 220, gx + 2, y + 320);
					c.stroke();
				}
			}
		}
		c.strokeStyle = 'rgba(70,35,18,0.5)';
		c.lineWidth = 3;
		for (let x = 0; x <= W; x += plank) {
			c.beginPath();
			c.moveTo(x, 0);
			c.lineTo(x, H);
			c.stroke();
		}
	});
	const floor = mesh(new THREE.PlaneGeometry(w, d), toon('#ffffff', { map: floorTex }), false);
	floor.rotation.x = -Math.PI / 2;
	floor.position.set(0, 0, cz);
	g.add(floor);

	// 방 바깥 바닥 (낮게 잡은 구도에서 허공이 보이지 않게)
	const outer = mesh(new THREE.PlaneGeometry(30, 30), toon('#4a3428'), false);
	outer.rotation.x = -Math.PI / 2;
	outer.position.set(0, -0.03, cz + 4);
	g.add(outer);

	// 문 밖 디딤돌
	const step = mesh(new THREE.BoxGeometry(1.2, 0.04, 1.2), toon('#b9a48c'), false);
	step.position.set(x0 - 0.6, -0.02, DOOR_Z);
	g.add(step);

	// 창으로 들어온 햇살 (격자 무늬)
	g.add(sunPatch(z0));

	g.add(backWall(stage));

	// 옆벽: 아래는 널판, 위는 회벽, 머리에 나무 띠
	const sideWall = (x: number, za: number, zb: number) => {
		const len = zb - za;
		const wall = mesh(new THREE.BoxGeometry(0.15, SIDE_H, len), toon(WALL));
		wall.position.set(x, SIDE_H / 2, (za + zb) / 2);
		const wain = mesh(new THREE.BoxGeometry(0.18, 0.55, len), toon('#ffffff', { map: boardTexture(len) }));
		wain.position.set(x, 0.275, (za + zb) / 2);
		const cap = mesh(new THREE.BoxGeometry(0.24, 0.07, len + 0.02), toon(BEAM));
		cap.position.set(x, SIDE_H + 0.03, (za + zb) / 2);
		g.add(wall, wain, cap);
	};
	sideWall(x0 - 0.07, z0, DOOR_Z - DOOR_W / 2);
	sideWall(x0 - 0.07, DOOR_Z + DOOR_W / 2, z1);
	sideWall(x1 + 0.07, z0, z1);
	// 옆벽 기둥
	for (const x of [x0 - 0.07, x1 + 0.07])
		for (const z of [-2.4, 0.2, 2.8]) {
			if (x < 0 && Math.abs(z - DOOR_Z) < 0.8) continue;
			const post = mesh(new THREE.BoxGeometry(0.2, SIDE_H + 0.05, 0.14), toon(BEAM));
			post.position.set(x, (SIDE_H + 0.05) / 2, z);
			g.add(post);
		}

	// 가까이 잡을 때만 보이는 높은 옆벽 (위에서 내려다볼 때는 가리지 않게 숨긴다)
	const upper = new THREE.Group();
	upper.name = CLOSEUP_WALLS;
	upper.visible = false;
	for (const x of [x0 - 0.07, x1 + 0.07]) {
		const wall = mesh(new THREE.BoxGeometry(0.15, WALL_H - SIDE_H, d), toon(WALL), false);
		wall.position.set(x, SIDE_H + (WALL_H - SIDE_H) / 2, cz);
		upper.add(wall);
		for (const z of [-2.4, 0.2, 2.8]) {
			const post = mesh(new THREE.BoxGeometry(0.2, WALL_H - SIDE_H, 0.14), toon(BEAM), false);
			post.position.set(x, SIDE_H + (WALL_H - SIDE_H) / 2, z);
			upper.add(post);
		}
		const beam = mesh(new THREE.BoxGeometry(0.22, 0.12, d), toon(BEAM), false);
		beam.position.set(x, WALL_H - 0.3, cz);
		upper.add(beam);
		// 작은 액자
		for (const [z, col] of [
			[-1.1, '#f6d6e8'],
			[1.5, '#cfe9d8'],
		] as const) {
			const fr = mesh(new THREE.BoxGeometry(0.04, 0.46, 0.38), toon('#7a4a2e'), false);
			const pic = mesh(new THREE.BoxGeometry(0.05, 0.36, 0.28), toon(col), false);
			fr.position.set(x - Math.sign(x) * 0.08, 1.85, z);
			pic.position.set(x - Math.sign(x) * 0.09, 1.85, z);
			upper.add(fr, pic);
		}
		// 벽등
		const lamp = lantern();
		lamp.position.set(x - Math.sign(x) * 0.22, 2.1, -3.6);
		upper.add(lamp);
	}
	g.add(upper);

	// 문틀과 바깥으로 열린 격자문
	const frameMat = toon(BEAM);
	for (const s of [-1, 1]) {
		const post = mesh(new THREE.BoxGeometry(0.22, SIDE_H + 0.2, 0.1), frameMat);
		post.position.set(x0 - 0.07, (SIDE_H + 0.2) / 2, DOOR_Z + s * (DOOR_W / 2 + 0.03));
		g.add(post);
	}
	const lintel = mesh(new THREE.BoxGeometry(0.24, 0.12, DOOR_W + 0.2), frameMat);
	lintel.position.set(x0 - 0.07, SIDE_H + 0.14, DOOR_Z);
	g.add(lintel);
	const leaf = new THREE.Group();
	const leafTex = latticeTexture(256, 512, 3, 7, '#f6ead0', '#6b3f26');
	const leafBody = mesh(new THREE.BoxGeometry(0.05, 1.18, DOOR_W - 0.05), [
		toon('#ffffff', { map: leafTex }),
		toon('#ffffff', { map: leafTex }),
		frameMat,
		frameMat,
		frameMat,
		frameMat,
	] as unknown as THREE.Material);
	leafBody.position.set(0, 0.59, (DOOR_W - 0.05) / 2);
	leaf.add(leafBody);
	leaf.position.set(x0 - 0.1, 0, DOOR_Z + DOOR_W / 2);
	leaf.rotation.y = -1.25;
	g.add(leaf);
	const mat = mesh(new THREE.PlaneGeometry(0.75, 0.95), toon('#ffffff', { map: wovenTexture('#d9b27a', '#b88d55') }), false);
	mat.rotation.x = -Math.PI / 2;
	mat.position.set(x0 + 0.45, 0.012, DOOR_Z);
	const meetingOnly = new THREE.Group();
	meetingOnly.name = MEETING_ONLY;
	meetingOnly.add(mat);
	g.add(meetingOnly);

	// 화분: 안쪽은 벚꽃 가지, 앞쪽은 수국과 넓은 잎
	g.add(blossomPot(-2.12, -4.62), blossomPot(2.12, -4.62));
	meetingOnly.add(hydrangeaPot(-2.15, 1.95), leafyPot(2.15, 1.95));

	// 미팅 테이블: 두꺼운 원목 상판, 삼베 러너, 가운데 꽃병
	const mt = stage.meeting.table;
	const mlen = mt.z1 - mt.z0;
	const mcz = (mt.z0 + mt.z1) / 2;
	const topTex = plankTexture(mlen);
	const top = outlined(new THREE.BoxGeometry(mt.width, 0.08, mlen), toon('#ffffff', { map: topTex }), 1.02);
	top.position.set(mt.x, TABLE_HEIGHT - 0.005, mcz);
	meetingOnly.add(top);
	for (const [lx, lz] of [
		[-1, -1],
		[1, -1],
		[-1, 1],
		[1, 1],
	] as const) {
		const leg = mesh(new THREE.BoxGeometry(0.1, TABLE_HEIGHT, 0.1), toon(WOOD_D));
		leg.position.set(mt.x + lx * (mt.width / 2 - 0.1), TABLE_HEIGHT / 2, mcz + lz * (mlen / 2 - 0.14));
		meetingOnly.add(leg);
	}
	const apron = mesh(new THREE.BoxGeometry(mt.width - 0.16, 0.08, mlen - 0.22), toon(WOOD_D));
	apron.position.set(mt.x, TABLE_HEIGHT - 0.08, mcz);
	meetingOnly.add(apron);
	const runner = mesh(new THREE.BoxGeometry(0.42, 0.006, mlen - 0.3), toon('#ffffff', { map: runnerTexture() }), false);
	runner.position.set(mt.x, TABLE_TOP + 0.002, mcz);
	meetingOnly.add(runner);
	meetingOnly.add(bigVase(mt.x, mcz));

	// ── 여기부터는 결과 발표 뒤 화면이 바뀌면 보이는 것들 (찻자리와 짜장면 가게) ──
	const cafe = new THREE.Group();
	cafe.name = CAFE_SET;
	cafe.visible = false;
	g.add(cafe);

	// 찻자리 둥근 탁자: 레이스 받침, 꽃병, 다과 접시
	for (const t of stage.teaTables) cafe.add(teaTable(t.center, t.radius, t.seats.length));
	// 빈 탁자: 시안처럼 창가에 늘 셋이 놓인다. 의자는 창가 쪽으로 둘
	for (const c of stage.spareTables) {
		cafe.add(teaTable(c, 0.42, 2));
		for (const deg of [140, 40]) {
			const th = (deg * Math.PI) / 180;
			const dx = Math.cos(th);
			const dz = -Math.sin(th);
			cafe.add(
				chair({
					id: 'spare',
					kind: 'chair',
					seat: { x: c.x + dx * 0.62, z: c.z + dz * 0.62 },
					standNode: '',
					yaw: Math.atan2(-dx, -dz),
					height: CHAIR_HEIGHT,
				}),
			);
		}
	}

	// 의자: 미팅 의자는 처음부터, 찻자리 의자와 스툴은 나중에
	for (const seat of stage.seats.values()) {
		const obj = seat.kind === 'chair' ? chair(seat) : stool(seat);
		(seat.id.startsWith('meet:') ? meetingOnly : cafe).add(obj);
	}

	// 엔딩의 긴 탁자: 시안처럼 화면을 가로질러 놓인 빈 자리 (찻잔만 남아 있다)
	cafe.add(longTable());

	// 짜장면 가게: 다방과 다른 곳이지만 한 장면에 겹쳐 놓은 앞쪽 무대 (시안)
	// 가게는 시안처럼 비스듬히: 돌리기 전 좌표로 만들고 통째로 돌린다 (스툴은 자리 좌표를 따라 이미 돌아가 있다)
	const shopPivot = new THREE.Group();
	shopPivot.position.set(SHOP_PIVOT.x, 0, SHOP_PIVOT.z);
	shopPivot.rotation.y = stage.shopYaw;
	const shopSet = new THREE.Group();
	shopSet.position.set(-SHOP_PIVOT.x, 0, -SHOP_PIVOT.z);
	shopPivot.add(shopSet);
	shopSet.add(shopGround(stage), counter(stage), shopFront(stage), shopBack(stage), shopEntrance(stage));
	cafe.add(shopPivot);
	cafe.add(hydrangeaPot(-2.0, 5.95), leafyPot(1.55, 6.85));

	return g;
}

/** 엔딩에 놓이는 가로 긴 탁자 (시안): 둘레에 의자 여섯, 가운데 러너와 꽃병, 찻잔과 냅킨 */
function longTable(): THREE.Group {
	const g = new THREE.Group();
	const L = LONG_TABLE.length;
	const W = LONG_TABLE.width;
	const top = outlined(new THREE.BoxGeometry(L, 0.08, W), toon('#ffffff', { map: plankTexture(L) }), 1.02);
	top.rotation.y = 0;
	top.position.y = TABLE_HEIGHT - 0.005;
	g.add(top);
	for (const [lx, lz] of [
		[-1, -1],
		[1, -1],
		[-1, 1],
		[1, 1],
	] as const) {
		const leg = mesh(new THREE.BoxGeometry(0.1, TABLE_HEIGHT, 0.1), toon(WOOD_D));
		leg.position.set(lx * (L / 2 - 0.14), TABLE_HEIGHT / 2, lz * (W / 2 - 0.1));
		g.add(leg);
	}
	const apron = mesh(new THREE.BoxGeometry(L - 0.22, 0.08, W - 0.16), toon(WOOD_D));
	apron.position.y = TABLE_HEIGHT - 0.08;
	g.add(apron);
	const runner = mesh(new THREE.BoxGeometry(L - 0.5, 0.006, 0.38), toon('#ffffff', { map: runnerTexture() }), false);
	runner.position.y = TABLE_TOP + 0.002;
	runner.rotation.y = 0;
	g.add(runner);
	const vase = bigVase(0, 0);
	vase.position.set(0, TABLE_TOP, 0);
	g.add(vase);
	// 의자: 뒤로 셋, 앞으로 둘(가운데는 비워 화면을 열어 둔다), 양 끝에 하나씩
	const chairs: [number, number, number][] = [
		[-0.72, -W / 2 - 0.3, 0],
		[0, -W / 2 - 0.3, 0],
		[0.72, -W / 2 - 0.3, 0],
		[-0.62, W / 2 + 0.3, Math.PI],
		[0.62, W / 2 + 0.3, Math.PI],
		[-L / 2 - 0.3, 0, Math.PI / 2],
		[L / 2 + 0.3, 0, -Math.PI / 2],
	];
	for (const [x, z, yaw] of chairs) {
		const c = chair({ id: 'long', kind: 'chair', seat: { x, z }, standNode: '', yaw, height: CHAIR_HEIGHT });
		c.rotation.y = yaw;
		g.add(c);
	}
	// 찻잔과 냅킨: 앞쪽 자리 앞에 하나씩, 뒤쪽 가운데 하나
	for (const [x, z] of [
		[-0.62, W / 2 - 0.2],
		[0.62, W / 2 - 0.2],
		[-0.72, -W / 2 + 0.2],
		[0.72, -W / 2 + 0.2],
	] as const) {
		g.add(teacup(x, z));
		const nap = mesh(new THREE.BoxGeometry(0.16, 0.006, 0.18), toon('#f4ecdc'), false);
		nap.position.set(x + 0.2, TABLE_TOP + 0.004, z);
		nap.rotation.y = 0.3;
		g.add(nap);
	}
	g.position.set(LONG_TABLE.x, 0, LONG_TABLE.z);
	// 시안처럼 가게와 반대로 살짝 비스듬히 (오른쪽 끝이 안쪽으로)
	g.rotation.y = 0.1;
	return g;
}

function teacup(x: number, z: number): THREE.Group {
	const g = new THREE.Group();
	const saucer = mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.012, 18), toon('#ffffff'), false);
	saucer.position.y = 0.006;
	const cup = outlined(new THREE.CylinderGeometry(0.045, 0.035, 0.06, 14), toon('#fffaf2'), 1.08);
	cup.position.y = 0.042;
	const tea = mesh(new THREE.CircleGeometry(0.04, 14), toon('#c98a4a'), false);
	tea.rotation.x = -Math.PI / 2;
	tea.position.y = 0.068;
	g.add(saucer, cup, tea);
	g.position.set(x, TABLE_TOP, z);
	return g;
}

function teaTable(center: { x: number; z: number }, radius: number, seats: number): THREE.Group {
	const tg = new THREE.Group();
	const ttop = outlined(new THREE.CylinderGeometry(radius, radius, 0.06, 32), toon(WOOD), 1.03);
	ttop.position.y = TABLE_HEIGHT;
	const pedestal = mesh(
		new THREE.LatheGeometry(
			[
				new THREE.Vector2(0.04, 0),
				new THREE.Vector2(0.07, 0.06),
				new THREE.Vector2(0.045, 0.14),
				new THREE.Vector2(0.06, 0.24),
				new THREE.Vector2(0.04, 0.36),
				new THREE.Vector2(0.05, TABLE_HEIGHT - 0.03),
			],
			12,
		),
		toon(WOOD_D),
	);
	tg.add(ttop, pedestal);
	for (let i = 0; i < 2; i++) {
		const foot = mesh(new THREE.BoxGeometry(0.42, 0.05, 0.07), toon(WOOD_D));
		foot.rotation.y = (i * Math.PI) / 4 + Math.PI / 4;
		foot.position.y = 0.03;
		tg.add(foot);
	}
	const lace = new THREE.Mesh(
		new THREE.CircleGeometry(0.3, 40),
		new THREE.MeshToonMaterial({ map: doilyTexture(), transparent: true, alphaTest: 0.4 }),
	);
	lace.rotation.x = -Math.PI / 2;
	lace.position.y = TABLE_TOP + 0.003;
	lace.receiveShadow = true;
	tg.add(lace);
	// 꽃병과 접시는 찻잔이 없는 쪽에 둔다
	const v = smallVase('#fff2b8');
	const plate = sweetsPlate();
	if (seats <= 2) {
		v.position.set(-0.1, TABLE_TOP, -0.2);
		plate.position.set(0.13, TABLE_TOP, -0.12);
	} else {
		v.position.set(0, TABLE_TOP, 0.02);
		plate.position.set(0, TABLE_TOP, 0.24);
	}
	tg.add(v, plate);
	tg.position.set(center.x, 0, center.z);
	return tg;
}

/* ───────────────────────── 뒷벽 ───────────────────────── */

function backWall(stage: StageLayout): THREE.Group {
	const g = new THREE.Group();
	const { x0, x1, z0 } = stage.room;
	const w = x1 - x0 + 0.3;
	const zf = z0; // 벽 앞면

	// 회벽
	const plaster = mesh(new THREE.BoxGeometry(w, WALL_H, 0.15), toon(WALL));
	plaster.position.set(0, WALL_H / 2, zf - 0.075);
	g.add(plaster);
	// 창 아래 널판
	const wain = mesh(new THREE.BoxGeometry(w, WIN.y0, 0.06), toon('#ffffff', { map: boardTexture(w) }));
	wain.position.set(0, WIN.y0 / 2, zf + 0.03);
	g.add(wain);

	// 창밖 풍경 (빛을 받지 않는 그림)
	const viewTex = imageTexture(WINDOW_VIEW_URL);
	const vw = WIN.x * 2;
	const vh = WIN.y1 - WIN.y0;
	viewTex.repeat.set(1, (vw / vh) / 2 > 1 ? 2 / (vw / vh) : 1);
	viewTex.offset.set(0, 0.12);
	const view = mesh(new THREE.PlaneGeometry(vw, vh), new THREE.MeshBasicMaterial({ map: viewTex, color: '#fff6ea' }), false);
	view.position.set(0, (WIN.y0 + WIN.y1) / 2, zf + 0.01);
	g.add(view);

	// 창살: 칸마다 가는 격자
	const barMat = toon('#7a4a2e');
	const panes = [-WIN.x, -WIN.x / 3, WIN.x / 3, WIN.x];
	for (let p = 0; p < 3; p++) {
		const pa = panes[p]!;
		const pb = panes[p + 1]!;
		for (let i = 1; i < 4; i++) {
			const x = pa + ((pb - pa) * i) / 4;
			const bar = mesh(new THREE.BoxGeometry(0.03, vh, 0.03), barMat, false);
			bar.position.set(x, (WIN.y0 + WIN.y1) / 2, zf + 0.04);
			g.add(bar);
		}
		for (let j = 1; j < 4; j++) {
			const y = WIN.y0 + (vh * j) / 4;
			const bar = mesh(new THREE.BoxGeometry(pb - pa, 0.03, 0.03), barMat, false);
			bar.position.set((pa + pb) / 2, y, zf + 0.04);
			g.add(bar);
		}
	}
	// 굵은 기둥과 보
	const beam = toon(BEAM);
	for (const x of [...panes, x0 - 0.05, x1 + 0.05]) {
		const post = mesh(new THREE.BoxGeometry(0.16, WALL_H, 0.12), beam);
		post.position.set(x, WALL_H / 2, zf + 0.05);
		g.add(post);
	}
	const sill = outlined(new THREE.BoxGeometry(WIN.x * 2 + 0.3, 0.07, 0.22), toon(WOOD_D), 1.02);
	sill.position.set(0, WIN.y0 - 0.02, zf + 0.1);
	const head = mesh(new THREE.BoxGeometry(w, 0.16, 0.14), beam);
	head.position.set(0, WIN.y1 + 0.06, zf + 0.06);
	const topBeam = mesh(new THREE.BoxGeometry(w, 0.2, 0.16), beam);
	topBeam.position.set(0, WALL_H - 0.15, zf + 0.06);
	g.add(sill, head, topBeam);

	// 커튼 (양 끝을 묶어 둔다)
	const rod = mesh(new THREE.CylinderGeometry(0.02, 0.02, WIN.x * 2 + 0.7, 8), toon('#8a5a3b'), false);
	rod.rotation.z = Math.PI / 2;
	rod.position.set(0, WIN.y1 + 0.2, zf + 0.16);
	g.add(rod);
	for (const s of [-1, 1]) {
		const c = curtain();
		c.position.set(s * (WIN.x + 0.08), 0, zf + 0.16);
		g.add(c);
	}

	// 간판
	const signTex = canvasTexture(1024, 360, (c, W, H) => {
		const r = 60;
		const plate = (inset: number, fill: string) => {
			c.beginPath();
			c.moveTo(r + inset, inset + 30);
			c.quadraticCurveTo(W / 2, inset - 10, W - r - inset, inset + 30);
			c.quadraticCurveTo(W - inset, inset + 30, W - inset, r + inset + 30);
			c.lineTo(W - inset, H - r - inset);
			c.quadraticCurveTo(W - inset, H - inset, W - r - inset, H - inset);
			c.quadraticCurveTo(W / 2, H - inset + 14, r + inset, H - inset);
			c.quadraticCurveTo(inset, H - inset, inset, H - r - inset);
			c.lineTo(inset, r + inset + 30);
			c.quadraticCurveTo(inset, inset + 30, r + inset, inset + 30);
			c.closePath();
			c.fillStyle = fill;
			c.fill();
		};
		plate(4, '#4a2616');
		plate(18, '#8a5230');
		plate(34, '#6a3a20');
		// 꽃 장식
		const blossom = (x: number, y: number, s: number) => {
			c.fillStyle = '#ffc6d6';
			for (let i = 0; i < 5; i++) {
				const a = (i / 5) * Math.PI * 2;
				c.beginPath();
				c.arc(x + Math.cos(a) * s, y + Math.sin(a) * s, s * 0.8, 0, Math.PI * 2);
				c.fill();
			}
			c.fillStyle = '#f08aa6';
			c.beginPath();
			c.arc(x, y, s * 0.45, 0, Math.PI * 2);
			c.fill();
		};
		c.strokeStyle = '#3b2012';
		c.lineWidth = 6;
		for (const s of [-1, 1]) {
			c.beginPath();
			c.moveTo(W / 2 + s * 470, 260);
			c.quadraticCurveTo(W / 2 + s * 420, 200, W / 2 + s * 380, 120);
			c.stroke();
			blossom(W / 2 + s * 455, 230, 18);
			blossom(W / 2 + s * 405, 150, 14);
			blossom(W / 2 + s * 430, 290, 12);
		}
		// 찻잔
		c.fillStyle = '#f3d9a8';
		c.beginPath();
		c.ellipse(W / 2, 58, 36, 10, 0, 0, Math.PI * 2);
		c.fill();
		c.fillRect(W / 2 - 30, 40, 60, 16);
		c.font = `bold 170px ${FONT}`;
		c.textAlign = 'center';
		c.textBaseline = 'middle';
		c.fillStyle = '#2e170b';
		c.fillText('궁합다방', W / 2 + 4, H / 2 + 34);
		c.fillStyle = '#ffe2a8';
		c.fillText('궁합다방', W / 2, H / 2 + 28);
	});
	const sign = new THREE.Mesh(
		new THREE.PlaneGeometry(2.3, 0.81),
		new THREE.MeshBasicMaterial({ map: signTex, transparent: true, alphaTest: 0.3 }),
	);
	sign.position.set(0, 3.12, zf + 0.15);
	g.add(sign);

	// 벽에 건 등불 둘
	for (const s of [-1, 1]) {
		const arm = mesh(new THREE.BoxGeometry(0.04, 0.04, 0.32), toon(BEAM), false);
		arm.position.set(s * 2.05, 3.5, zf + 0.16);
		const lamp = lantern();
		lamp.position.set(s * 2.05, 3.0, zf + 0.3);
		const light = new THREE.PointLight('#ffb35c', 2.2, 5.5, 1.4);
		light.position.set(s * 2.05, 2.95, zf + 0.5);
		g.add(arm, lamp, light);
	}

	// 오른쪽 위에서 늘어진 넝쿨
	for (const [x, len] of [
		[1.65, 1.2],
		[1.85, 1.7],
		[2.1, 1.35],
		[-2.15, 0.9],
	] as const)
		g.add(vine(x, WALL_H - 0.25, zf + 0.18, len));

	return g;
}

function sunPatch(z0: number): THREE.Mesh {
	const tex = latticeTexture(512, 256, 12, 4, 'rgba(255,236,190,1)', 'rgba(0,0,0,0)', true);
	const geo = new THREE.PlaneGeometry(4.0, 2.6);
	// 비스듬히 비치는 평행사변형
	const pos = geo.attributes.position as THREE.BufferAttribute;
	for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + pos.getY(i) * -0.35);
	const m = new THREE.Mesh(
		geo,
		new THREE.MeshBasicMaterial({
			map: tex,
			transparent: true,
			opacity: 0.32,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
		}),
	);
	m.rotation.x = -Math.PI / 2;
	m.position.set(0.35, 0.012, z0 + 1.9);
	return m;
}

function curtain(): THREE.Group {
	const g = new THREE.Group();
	const cloth = toon('#f8eedc');
	const tieY = 1.25;
	for (let i = 0; i < 3; i++) {
		const dx = (i - 1) * 0.055;
		const upper = mesh(new THREE.CylinderGeometry(0.06, 0.025, WIN.y1 + 0.2 - tieY, 10), cloth, false);
		upper.position.set(dx * 1.5, (WIN.y1 + 0.2 + tieY) / 2, 0);
		const lower = mesh(new THREE.CylinderGeometry(0.025, 0.07, tieY - 0.55, 10), cloth, false);
		lower.position.set(dx * 1.6, (tieY + 0.55) / 2, 0.01);
		g.add(upper, lower);
	}
	const tie = mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 16), toon('#d9a35a'), false);
	tie.rotation.x = Math.PI / 2;
	tie.position.y = tieY;
	g.add(tie);
	return g;
}

function lantern(): THREE.Group {
	const g = new THREE.Group();
	const paperTex = canvasTexture(128, 192, (c, W, H) => {
		const grd = c.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W);
		grd.addColorStop(0, '#fff3d0');
		grd.addColorStop(1, '#ffc977');
		c.fillStyle = grd;
		c.fillRect(0, 0, W, H);
		c.strokeStyle = '#8a4e2a';
		c.lineWidth = 3;
		c.beginPath();
		c.moveTo(20, H - 20);
		c.quadraticCurveTo(50, 110, 96, 40);
		c.stroke();
		for (const [x, y] of [
			[40, 120],
			[70, 80],
			[92, 46],
			[56, 140],
		] as const) {
			c.fillStyle = '#f7a3ba';
			for (let i = 0; i < 5; i++) {
				const a = (i / 5) * Math.PI * 2;
				c.beginPath();
				c.arc(x + Math.cos(a) * 7, y + Math.sin(a) * 7, 6, 0, Math.PI * 2);
				c.fill();
			}
		}
	});
	const body = mesh(new THREE.BoxGeometry(0.22, 0.32, 0.22), new THREE.MeshBasicMaterial({ map: paperTex }), false);
	g.add(body);
	const frame = toon(BEAM);
	for (const [sx, sz] of [
		[-1, -1],
		[1, -1],
		[-1, 1],
		[1, 1],
	] as const) {
		const p = mesh(new THREE.BoxGeometry(0.03, 0.36, 0.03), frame, false);
		p.position.set(sx * 0.115, 0, sz * 0.115);
		g.add(p);
	}
	const cap = mesh(new THREE.ConeGeometry(0.2, 0.1, 4), frame, false);
	cap.rotation.y = Math.PI / 4;
	cap.position.y = 0.22;
	const base = mesh(new THREE.BoxGeometry(0.27, 0.04, 0.27), frame, false);
	base.position.y = -0.18;
	const ring = mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 10), frame, false);
	ring.position.y = 0.3;
	g.add(cap, base, ring);
	return g;
}

function vine(x: number, y: number, z: number, len: number): THREE.Group {
	const g = new THREE.Group();
	const leaf = toon('#7cc46a');
	const dark = toon('#4f9a4c');
	const n = Math.round(len / 0.11);
	for (let i = 0; i < n; i++) {
		const l = mesh(new THREE.SphereGeometry(0.05 - i * 0.0012, 8, 6), i % 3 === 0 ? dark : leaf, false);
		l.scale.set(1.2, 0.7, 0.6);
		l.position.set(Math.sin(i * 1.7) * 0.05, -i * 0.11, 0);
		g.add(l);
	}
	g.position.set(x, y, z);
	return g;
}

/* ───────────────────────── 소품 ───────────────────────── */

function blossomPot(x: number, z: number): THREE.Group {
	const g = new THREE.Group();
	const pot = outlined(
		new THREE.LatheGeometry(
			[
				new THREE.Vector2(0.0, 0),
				new THREE.Vector2(0.13, 0),
				new THREE.Vector2(0.2, 0.14),
				new THREE.Vector2(0.17, 0.32),
				new THREE.Vector2(0.09, 0.42),
				new THREE.Vector2(0.1, 0.47),
			],
			20,
		),
		toon('#f4efe4'),
		1.04,
	);
	g.add(pot);
	const band = mesh(new THREE.TorusGeometry(0.19, 0.012, 6, 24), toon('#e48aa3'), false);
	band.rotation.x = Math.PI / 2;
	band.position.y = 0.17;
	g.add(band);
	const branch = toon('#6b3f26');
	const petal = toon('#ffc3d3');
	const petal2 = toon('#ff9fb9');
	const twigs: [number, number, number][] = [
		[0.25, 0.9, 0.0],
		[-0.3, 1.0, 0.1],
		[0.05, 1.1, -0.2],
		[-0.1, 0.8, 0.3],
	];
	for (const [tx, ty, tz] of twigs) {
		const dir = new THREE.Vector3(tx, ty, tz);
		const len = dir.length();
		const tw = mesh(new THREE.CylinderGeometry(0.008, 0.016, len, 5), branch, false);
		tw.position.copy(dir.clone().multiplyScalar(0.5)).add(new THREE.Vector3(0, 0.45, 0));
		tw.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
		g.add(tw);
		for (let k = 0; k < 5; k++) {
			const f = 0.45 + k * 0.13;
			const b = mesh(new THREE.SphereGeometry(0.055 - k * 0.004, 8, 6), k % 2 ? petal : petal2, false);
			b.position.set(tx * f + Math.sin(k * 2.1) * 0.05, 0.45 + ty * f, tz * f + Math.cos(k * 1.7) * 0.05);
			g.add(b);
		}
	}
	g.position.set(x, 0, z);
	return g;
}

function hydrangeaPot(x: number, z: number): THREE.Group {
	const g = new THREE.Group();
	const pot = outlined(new THREE.CylinderGeometry(0.19, 0.14, 0.3, 18), toon('#f2ede2'), 1.05);
	pot.position.y = 0.15;
	g.add(pot);
	const leaf = toon('#5fae5d');
	for (let i = 0; i < 5; i++) {
		const a = (i / 5) * Math.PI * 2;
		const l = mesh(new THREE.SphereGeometry(0.1, 10, 8), leaf, false);
		l.scale.set(1.3, 0.5, 0.8);
		l.position.set(Math.cos(a) * 0.15, 0.36, Math.sin(a) * 0.15);
		l.rotation.y = -a;
		g.add(l);
	}
	for (const [hx, hy, hz, col] of [
		[0, 0.52, 0, '#a78bea'],
		[0.12, 0.45, 0.08, '#c3a8f5'],
		[-0.12, 0.46, -0.05, '#8f7ae0'],
	] as const) {
		const h = outlined(new THREE.IcosahedronGeometry(0.11, 1), toon(col), 1.06);
		h.position.set(hx, hy, hz);
		g.add(h);
	}
	g.position.set(x, 0, z);
	return g;
}

function leafyPot(x: number, z: number): THREE.Group {
	const g = new THREE.Group();
	const pot = outlined(new THREE.CylinderGeometry(0.19, 0.14, 0.3, 18), toon('#f2ede2'), 1.05);
	pot.position.y = 0.15;
	g.add(pot);
	const leaf = toon('#5fae5d');
	const leaf2 = toon('#7cc46a');
	for (let i = 0; i < 9; i++) {
		const a = (i / 9) * Math.PI * 2;
		const tilt = 0.5 + (i % 3) * 0.2;
		const l = mesh(new THREE.SphereGeometry(0.12, 10, 8), i % 2 ? leaf : leaf2, false);
		l.scale.set(0.55, 0.18, 1.3);
		l.position.set(Math.cos(a) * 0.14, 0.42 + (i % 3) * 0.08, Math.sin(a) * 0.14);
		l.rotation.set(0, -a + Math.PI / 2, 0);
		l.rotateX(-tilt);
		g.add(l);
	}
	g.position.set(x, 0, z);
	return g;
}

function bigVase(x: number, z: number): THREE.Group {
	const g = new THREE.Group();
	const v = outlined(
		new THREE.LatheGeometry(
			[
				new THREE.Vector2(0.0, 0),
				new THREE.Vector2(0.05, 0),
				new THREE.Vector2(0.08, 0.06),
				new THREE.Vector2(0.06, 0.13),
				new THREE.Vector2(0.03, 0.17),
				new THREE.Vector2(0.04, 0.19),
			],
			16,
		),
		toon('#c9a46a'),
		1.05,
	);
	g.add(v);
	const stem = toon('#6b4a2a');
	const flower = toon('#fffaf0');
	for (let i = 0; i < 7; i++) {
		const a = (i / 7) * Math.PI * 2;
		const r = 0.07 + (i % 2) * 0.04;
		const tip = new THREE.Vector3(Math.cos(a) * r, 0.36 + (i % 3) * 0.04, Math.sin(a) * r * 0.7);
		const s = mesh(new THREE.CylinderGeometry(0.004, 0.006, tip.length(), 4), stem, false);
		s.position.copy(tip.clone().multiplyScalar(0.5)).add(new THREE.Vector3(0, 0.15, 0));
		s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().normalize());
		g.add(s);
		for (let k = 0; k < 3; k++) {
			const f = 0.6 + k * 0.2;
			const b = mesh(new THREE.SphereGeometry(0.022, 6, 5), flower, false);
			b.position.set(tip.x * f, 0.15 + tip.y * f, tip.z * f);
			g.add(b);
		}
	}
	g.position.set(x, TABLE_TOP, z);
	return g;
}

function smallVase(flowerColor: string): THREE.Group {
	const g = new THREE.Group();
	const v = outlined(new THREE.CylinderGeometry(0.03, 0.045, 0.1, 12), toon('#f4efe4'), 1.1);
	v.position.y = 0.05;
	g.add(v);
	const f = toon(flowerColor);
	for (let i = 0; i < 4; i++) {
		const a = (i / 4) * Math.PI * 2;
		const b = mesh(new THREE.SphereGeometry(0.028, 8, 6), f, false);
		b.position.set(Math.cos(a) * 0.035, 0.15 + (i % 2) * 0.02, Math.sin(a) * 0.035);
		g.add(b);
	}
	const leaf = mesh(new THREE.SphereGeometry(0.03, 6, 5), toon('#6fbf73'), false);
	leaf.scale.set(1.4, 0.5, 0.8);
	leaf.position.y = 0.11;
	g.add(leaf);
	return g;
}

function sweetsPlate(): THREE.Group {
	const g = new THREE.Group();
	const plate = mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.015, 20), toon('#ffffff'), false);
	plate.position.y = 0.008;
	g.add(plate);
	for (const [x, z, col] of [
		[-0.03, 0.0, '#ffb3c7'],
		[0.02, -0.025, '#c9e8a8'],
		[0.025, 0.025, '#fff1c2'],
	] as const) {
		const b = mesh(new THREE.SphereGeometry(0.024, 10, 8), toon(col), false);
		b.position.set(x, 0.035, z);
		g.add(b);
	}
	return g;
}

function chair(seat: Seat): THREE.Group {
	const g = new THREE.Group();
	const wood = toon(WOOD);
	const dark = toon(WOOD_D);
	const frame = outlined(new THREE.BoxGeometry(0.42, 0.05, 0.42), wood, 1.04);
	frame.position.y = CHAIR_HEIGHT - 0.01;
	const weave = mesh(new THREE.BoxGeometry(0.36, 0.03, 0.36), toon('#ffffff', { map: wovenTexture('#e0bd7e', '#b98f52') }), false);
	weave.position.y = CHAIR_HEIGHT + 0.02;
	g.add(frame, weave);
	for (const [lx, lz] of [
		[-0.17, -0.17],
		[0.17, -0.17],
		[-0.17, 0.17],
		[0.17, 0.17],
	] as const) {
		const leg = mesh(new THREE.CylinderGeometry(0.022, 0.026, CHAIR_HEIGHT, 8), dark);
		leg.position.set(lx, CHAIR_HEIGHT / 2, lz);
		g.add(leg);
	}
	// 등받이: 기둥 둘, 살 셋, 둥근 머리판
	const backH = 0.46;
	for (const sx of [-0.18, 0.18]) {
		const post = mesh(new THREE.CylinderGeometry(0.022, 0.022, backH, 8), dark);
		post.position.set(sx, CHAIR_HEIGHT + backH / 2, -0.19);
		g.add(post);
	}
	for (const sx of [-0.09, 0, 0.09]) {
		const slat = mesh(new THREE.BoxGeometry(0.035, backH - 0.12, 0.02), wood, false);
		slat.position.set(sx, CHAIR_HEIGHT + (backH - 0.12) / 2 + 0.02, -0.19);
		g.add(slat);
	}
	const crest = outlined(new THREE.BoxGeometry(0.42, 0.09, 0.04), wood, 1.05);
	crest.position.set(0, CHAIR_HEIGHT + backH - 0.02, -0.19);
	g.add(crest);
	g.position.set(seat.seat.x, 0, seat.seat.z);
	g.rotation.y = seat.yaw + seatCheat(seat);
	return g;
}

function stool(seat: Seat): THREE.Group {
	const g = new THREE.Group();
	const cushion = outlined(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 20), toon('#c4413c'), 1.04);
	cushion.position.y = STOOL_HEIGHT;
	const puff = mesh(new THREE.SphereGeometry(0.17, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), toon('#c4413c'), false);
	puff.scale.y = 0.22;
	puff.position.y = STOOL_HEIGHT + 0.04;
	const rim = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 18), toon(WOOD_L));
	rim.position.y = STOOL_HEIGHT - 0.055;
	g.add(cushion, puff, rim);
	const legMat = toon(WOOD);
	for (let i = 0; i < 4; i++) {
		const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
		const leg = mesh(new THREE.CylinderGeometry(0.018, 0.022, STOOL_HEIGHT - 0.04, 6), legMat);
		leg.position.set(Math.cos(a) * 0.12, (STOOL_HEIGHT - 0.04) / 2, Math.sin(a) * 0.12);
		leg.rotation.set(Math.sin(a) * -0.1, 0, Math.cos(a) * 0.1);
		g.add(leg);
	}
	const ring = mesh(new THREE.TorusGeometry(0.13, 0.012, 6, 18), legMat);
	ring.rotation.x = Math.PI / 2;
	ring.position.y = 0.15;
	g.add(ring);
	g.position.set(seat.seat.x, 0, seat.seat.z);
	g.name = `stool:${seat.id}`;
	return g;
}

/* ───────────────────────── 짜장면 가게 ───────────────────────── */

function counter(stage: StageLayout): THREE.Group {
	const g = new THREE.Group();
	const c = stage.counter;
	const cw = c.x1 - c.x0;
	const cd = c.z1 - c.z0;
	const cx = (c.x0 + c.x1) / 2;
	const cz = (c.z0 + c.z1) / 2;
	// 붉은 널판 앞면
	const frontTex = canvasTexture(1024, 192, (ctx, W, H) => {
		ctx.fillStyle = '#8f3429';
		ctx.fillRect(0, 0, W, H);
		const n = 22;
		for (let i = 0; i < n; i++) {
			const shade = 0.9 + ((i * 7) % 5) * 0.035;
			ctx.fillStyle = `rgb(${168 * shade},${62 * shade},${48 * shade})`;
			ctx.fillRect((i * W) / n + 3, 0, W / n - 6, H);
		}
		ctx.fillStyle = '#6a241c';
		ctx.fillRect(0, 0, W, 16);
		ctx.fillRect(0, H - 22, W, 22);
	});
	const bodyMat = toon('#ffffff', { map: frontTex });
	const side = toon('#8f3429');
	const body = outlined(new THREE.BoxGeometry(cw, c.height, cd), [side, side, side, side, bodyMat, bodyMat] as unknown as THREE.Material, 1.015);
	body.position.set(cx, c.height / 2, cz);
	const top = outlined(new THREE.BoxGeometry(cw + 0.1, 0.075, cd + 0.16), toon('#ffffff', { map: counterTopTexture() }), 1.015);
	top.position.set(cx, c.height + 0.025, cz - 0.03);
	g.add(body, top);
	// 카운터 앞 빈 스툴 둘 (시안)
	for (const x of [0.2, 1.3]) g.add(stool({ id: 'front', kind: 'stool', seat: { x, z: c.z1 + 0.36 }, standNode: '', yaw: 0, height: STOOL_HEIGHT }));
	// 단무지 통, 수저통, 양념병
	const jar = outlined(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 14), toon('#ffd93b'), 1.08);
	jar.position.set(c.x1 - 0.18, c.height + 0.12, cz);
	const holder = outlined(new THREE.CylinderGeometry(0.045, 0.045, 0.13, 12), toon('#c9ced6'), 1.08);
	holder.position.set(c.x0 + 0.14, c.height + 0.115, cz);
	g.add(jar, holder);
	for (let i = 0; i < 5; i++) {
		const st = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 4), toon('#d8a868'), false);
		st.position.set(c.x0 + 0.14 + (i - 2) * 0.012, c.height + 0.2, cz + Math.sin(i) * 0.01);
		st.rotation.z = (i - 2) * 0.06;
		g.add(st);
	}
	for (const [dx, col] of [
		[0.26, '#3a1d12'],
		[0.33, '#7a2a1f'],
	] as const) {
		const b = outlined(new THREE.CylinderGeometry(0.025, 0.03, 0.12, 10), toon(col), 1.1);
		b.position.set(c.x0 + dx, c.height + 0.11, cz);
		const capm = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.025, 8), toon('#d33f3f'), false);
		capm.position.set(c.x0 + dx, c.height + 0.18, cz);
		g.add(b, capm);
	}
	return g;
}

/** 가게 틀 (시안): 짙은 붉은 옆벽과 앞 처마 벽, 형광등과 간판, 붉은 기와 지붕 */
const SHOP = {
	/** 왼쪽 옆벽 x */
	x0: -0.98,
	/** 뒤(유리창) z, 처마 벽 z */
	back: 2.9,
	front: 3.3,
	/** 카운터 앞 (옆벽 아랫부분이 여기까지) */
	counterFront: 4.5,
	/** 처마 벽 아래·위 높이 */
	eaveLow: 1.62,
	eaveHigh: 1.98,
	/** 낮은 외쪽 지붕: 뒤쪽 높은 끝 */
	ridgeZ: 2.98,
	ridgeY: 2.24,
	red: '#8a2c25',
	redDark: '#5e1c18',
} as const;
/** 엔딩의 가로 긴 탁자 자리 */
const LONG_TABLE = { x: -0.15, z: -1.15, length: 2.5, width: 0.95 } as const;
/** 가게 바닥이 시작되는 선 (카운터 앞면과 입구 문틀) */
const SHOP_GROUND_Z = 4.62;

/** 시안의 붉은 기와: 줄마다 아래 끝이 살짝 둥글고, 윗줄이 아랫줄 위에 그림자를 드리운다 */
function tileTexture(): THREE.Texture {
	return cached('roofTiles', () =>
		canvasTexture(512, 256, (ctx, W, H) => {
			const rows = 4;
			const cols = 8;
			const th = H / rows;
			const tw = W / cols;
			ctx.fillStyle = '#7e2f2a';
			ctx.fillRect(0, 0, W, H);
			for (let r = 0; r < rows; r++) {
				const y = r * th;
				for (let k = -1; k <= cols; k++) {
					const x = (k + (r % 2) * 0.5) * tw;
					const shade = 0.95 + (((r * 5 + k * 3 + 20) % 7) / 7) * 0.08;
					const grd = ctx.createLinearGradient(0, y, 0, y + th);
					grd.addColorStop(0, `rgb(${150 * shade},${62 * shade},${56 * shade})`);
					grd.addColorStop(0.55, `rgb(${176 * shade},${80 * shade},${70 * shade})`);
					grd.addColorStop(0.9, `rgb(${196 * shade},${100 * shade},${86 * shade})`);
					grd.addColorStop(1, `rgb(${120 * shade},${46 * shade},${42 * shade})`);
					ctx.fillStyle = grd;
					ctx.beginPath();
					ctx.moveTo(x + 1, y);
					ctx.lineTo(x + tw - 1, y);
					ctx.lineTo(x + tw - 1, y + th - 8);
					ctx.quadraticCurveTo(x + tw - 1, y + th, x + tw - 8, y + th);
					ctx.lineTo(x + 8, y + th);
					ctx.quadraticCurveTo(x + 1, y + th, x + 1, y + th - 8);
					ctx.fill();
				}
				// 윗줄 그림자
				const sh = ctx.createLinearGradient(0, y, 0, y + 14);
				sh.addColorStop(0, 'rgba(60,15,12,0.55)');
				sh.addColorStop(1, 'rgba(60,15,12,0)');
				ctx.fillStyle = sh;
				ctx.fillRect(0, y, W, 14);
			}
		}),
	);
}

/** 카운터 상판: 따뜻한 원목 */
function counterTopTexture(): THREE.Texture {
	return cached('counterTop', () =>
		canvasTexture(512, 64, (ctx, W, H) => {
			ctx.fillStyle = '#9a5732';
			ctx.fillRect(0, 0, W, H);
			ctx.strokeStyle = 'rgba(90,44,22,0.35)';
			ctx.lineWidth = 2;
			for (let i = 0; i < 7; i++) {
				const y = 6 + i * 8 + (i % 2) * 2;
				ctx.beginPath();
				ctx.moveTo(0, y);
				ctx.bezierCurveTo(W * 0.3, y + 3, W * 0.6, y - 3, W, y + 1);
				ctx.stroke();
			}
			ctx.fillStyle = 'rgba(255,220,180,0.18)';
			ctx.fillRect(0, H - 10, W, 10);
		}),
	);
}

function plankTex(color: string, dark: string, n: number): THREE.Texture {
	return cached(`planks:${color}:${n}`, () =>
		canvasTexture(256, 256, (ctx, W, H) => {
			ctx.fillStyle = dark;
			ctx.fillRect(0, 0, W, H);
			const c = new THREE.Color(color);
			for (let i = 0; i < n; i++) {
				const k = 0.9 + ((i * 7) % 5) * 0.035;
				ctx.fillStyle = `rgb(${c.r * 255 * k},${c.g * 255 * k},${c.b * 255 * k})`;
				ctx.fillRect((i * W) / n + 2, 0, W / n - 4, H);
			}
		}),
	);
}

/** 늘 보이는 가게 틀: 옆벽, 처마 벽, 형광등, 간판, 지붕 */
function shopFront(stage: StageLayout): THREE.Group {
	const g = new THREE.Group();
	g.name = SHOP_ROOF;
	const xb = stage.room.x1 + 0.05;
	const xa = SHOP.x0;
	const len = xb - xa;
	const cx = (xa + xb) / 2;
	const wallTex = plankTex(SHOP.red, SHOP.redDark, 10);

	// 왼쪽 옆벽: 아래는 카운터 높이까지 막고, 위는 처마까지 기둥과 판
	const sideLen = SHOP.front - SHOP.back;
	const lowLen = SHOP.counterFront - SHOP.back;
	const lower = outlined(new THREE.BoxGeometry(0.1, 0.95, lowLen), toon('#ffffff', { map: wallTex }), 1.02);
	lower.position.set(xa, 0.475, (SHOP.counterFront + SHOP.back) / 2);
	const post = outlined(new THREE.BoxGeometry(0.12, SHOP.eaveHigh, 0.12), toon(SHOP.redDark), 1.04);
	post.position.set(xa, SHOP.eaveHigh / 2, SHOP.front);
	const backPost = outlined(new THREE.BoxGeometry(0.12, SHOP.eaveHigh, 0.12), toon(SHOP.redDark), 1.04);
	backPost.position.set(xa, SHOP.eaveHigh / 2, SHOP.back);
	const upper = outlined(new THREE.BoxGeometry(0.08, SHOP.eaveHigh - 1.55, sideLen), toon('#ffffff', { map: wallTex }), 1.02);
	upper.position.set(xa, (SHOP.eaveHigh + 1.55) / 2, (SHOP.front + SHOP.back) / 2);
	g.add(lower, post, backPost, upper);

	// 처마 벽 (형광등과 간판이 붙는 붉은 띠)
	const eaveH = SHOP.eaveHigh - SHOP.eaveLow;
	const bandTex = tileTexture().clone();
	bandTex.wrapS = bandTex.wrapT = THREE.RepeatWrapping;
	bandTex.repeat.set(len / 1.9, eaveH / 0.42);
	bandTex.needsUpdate = true;
	const band = outlined(new THREE.BoxGeometry(len, eaveH, 0.1), toon('#ffffff', { map: bandTex }), 1.02);
	band.position.set(cx, SHOP.eaveLow + eaveH / 2, SHOP.front);
	const trim = mesh(new THREE.BoxGeometry(len + 0.04, 0.04, 0.14), toon(SHOP.redDark));
	trim.position.set(cx, SHOP.eaveLow - 0.01, SHOP.front);
	g.add(band, trim);

	// 형광등: 처마 벽 앞에 길게, 차가운 빛
	const tx = cx - 0.15;
	const holder = mesh(new THREE.BoxGeometry(1.5, 0.05, 0.07), toon('#cfd6de'), false);
	holder.position.set(tx, SHOP.eaveLow + 0.12, SHOP.front + 0.09);
	const tube = mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.42, 10), flat('#f2f9ff'), false);
	tube.rotation.z = Math.PI / 2;
	tube.position.set(tx, SHOP.eaveLow + 0.08, SHOP.front + 0.12);
	const halo = mesh(new THREE.PlaneGeometry(1.7, 0.22), new THREE.MeshBasicMaterial({ color: '#dff0ff', transparent: true, opacity: 0.35, depthWrite: false }), false);
	halo.position.set(tx, SHOP.eaveLow + 0.08, SHOP.front + 0.1);
	g.add(holder, tube, halo);
	const cool = new THREE.PointLight('#d6e8ff', 2.4, 3.2, 1.4);
	cool.position.set(tx, SHOP.eaveLow - 0.15, SHOP.front - 0.5);
	g.add(cool);

	// 짜장면 간판: 형광등 아래 처마 끝에 매단다
	const signTex = canvasTexture(512, 200, (ctx, W, H) => {
		ctx.fillStyle = '#fffaf0';
		ctx.fillRect(0, 0, W, H);
		ctx.strokeStyle = '#b8302a';
		ctx.lineWidth = 10;
		ctx.strokeRect(10, 10, W - 20, H - 20);
		ctx.lineWidth = 3;
		ctx.strokeRect(26, 26, W - 52, H - 52);
		ctx.fillStyle = '#2a1a14';
		ctx.font = `bold 104px ${FONT}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText('짜장면', W / 2, H / 2 + 6);
	});
	const sy = SHOP.eaveLow - 0.24;
	const board = outlined(new THREE.BoxGeometry(0.72, 0.28, 0.03), toon('#ffffff'), 1.04);
	board.position.set(tx, sy, SHOP.front + 0.02);
	const face = mesh(new THREE.PlaneGeometry(0.7, 0.27), new THREE.MeshBasicMaterial({ map: signTex }), false);
	face.position.set(tx, sy, SHOP.front + 0.04);
	g.add(board, face);
	for (const s of [-1, 1]) {
		const wire = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.12, 4), toon('#444'), false);
		wire.position.set(tx + s * 0.28, SHOP.eaveLow - 0.06, SHOP.front + 0.02);
		g.add(wire);
	}

	// 지붕 (시안): 처마 벽 위에 얹은 낮은 외쪽 지붕. 넓적한 붉은 기와, 왼쪽 끝은 삼각 박공
	const over = 0.12;
	const fz = SHOP.front + over;
	const fy = SHOP.eaveHigh - 0.03;
	const bz = SHOP.ridgeZ;
	const by = SHOP.ridgeY;
	const lx = xa - over;
	const slope = Math.hypot(fz - bz, fy - by);
	const roofTex = tileTexture().clone();
	roofTex.wrapS = roofTex.wrapT = THREE.RepeatWrapping;
	roofTex.repeat.set((xb - lx) / 1.9, slope / 0.42);
	roofTex.needsUpdate = true;
	const shape = new THREE.BufferGeometry();
	shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array([lx, fy, fz, xb, fy, fz, xb, by, bz, lx, by, bz]), 3));
	shape.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
	shape.setIndex([0, 1, 2, 0, 2, 3]);
	shape.computeVertexNormals();
	const roof = new THREE.Mesh(shape, toon('#ffffff', { map: roofTex, side: THREE.DoubleSide }));
	roof.castShadow = true;
	roof.receiveShadow = true;
	g.add(roof);
	// 박공 (왼쪽 끝 삼각)
	const gable = new THREE.BufferGeometry();
	gable.setAttribute('position', new THREE.BufferAttribute(new Float32Array([lx, fy, fz, lx, by, bz, lx, fy - 0.02, bz]), 3));
	gable.setIndex([0, 1, 2]);
	gable.computeVertexNormals();
	g.add(new THREE.Mesh(gable, toon(SHOP.redDark, { side: THREE.DoubleSide })));
	// 용마루와 처마 끝 테두리
	const ridgeCap = mesh(new THREE.BoxGeometry(xb - lx + 0.04, 0.07, 0.12), toon('#7a2a24'));
	ridgeCap.position.set((lx + xb) / 2, by + 0.02, bz);
	const eave = mesh(new THREE.BoxGeometry(xb - lx + 0.04, 0.07, 0.07), toon(SHOP.redDark));
	eave.position.set((lx + xb) / 2, fy - 0.02, fz);
	const verge = mesh(new THREE.BoxGeometry(0.06, 0.06, slope + 0.06), toon(SHOP.redDark));
	verge.position.set(lx, (fy + by) / 2, (fz + bz) / 2);
	verge.rotation.x = -Math.atan2(by - fy, fz - bz);
	g.add(ridgeCap, eave, verge);
	return g;
}

/**
 * 가게 바닥: 다방 마루와 결이 다른 가로 널 (시안). 다방 위에 겹쳐 놓은 다른 곳처럼 보이게 한다.
 * 카운터 안쪽(손님 자리)은 짙은 타일.
 */
function shopGround(stage: StageLayout): THREE.Group {
	const g = new THREE.Group();
	const { x0, x1 } = stage.room;
	const z0 = SHOP_GROUND_Z;
	const z1 = stage.room.z1 + 2.2;
	const tex = cached('shopFloor', () =>
		canvasTexture(1024, 512, (c, W, H) => {
			c.fillStyle = '#4e2a17';
			c.fillRect(0, 0, W, H);
			const rowH = H / 6;
			let k = 0;
			for (let r = 0; r < 6; r++) {
				const off = ((r * 37) % 5) * 70;
				for (let x = -off; x < W; x += 340) {
					const shade = 0.86 + (((k++ * 29) % 11) / 11) * 0.18;
					c.fillStyle = `rgb(${150 * shade},${88 * shade},${50 * shade})`;
					c.fillRect(x + 3, r * rowH + 3, 334, rowH - 6);
					c.strokeStyle = 'rgba(80,40,20,0.22)';
					c.lineWidth = 2;
					for (let s2 = 0; s2 < 2; s2++) {
						const y = r * rowH + 18 + s2 * 26;
						c.beginPath();
						c.moveTo(x + 8, y);
						c.bezierCurveTo(x + 110, y + 6, x + 220, y - 6, x + 330, y + 2);
						c.stroke();
					}
				}
			}
		}),
	);
	const t = tex.clone();
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.repeat.set((x1 - x0) / 3.2, (z1 - z0) / 1.6);
	t.needsUpdate = true;
	const floor = mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), toon('#ffffff', { map: t }), false);
	floor.rotation.x = -Math.PI / 2;
	floor.position.set((x0 + x1) / 2, 0.006, (z0 + z1) / 2);
	// 경계 문턱: 다방과 가게 사이를 가르는 짙은 나무 턱
	const sill = mesh(new THREE.BoxGeometry(x1 - x0, 0.035, 0.08), toon(BEAM), false);
	sill.position.set((x0 + x1) / 2, 0.018, z0);
	// 카운터 안 바닥
	const inner = mesh(new THREE.PlaneGeometry(x1 - SHOP.x0, z0 - SHOP.back), toon('#5a4a44'), false);
	inner.rotation.x = -Math.PI / 2;
	inner.position.set((SHOP.x0 + x1) / 2, 0.005, (SHOP.back + z0) / 2);
	g.add(floor, sill, inner);
	return g;
}

/**
 * 가게 왼쪽 입구 (시안): 나무 문틀과 양옆으로 밀어 연 격자문, 문 너머 바깥 햇빛.
 * 배달원이 이 문간에 서서 인사한다.
 */
function shopEntrance(stage: StageLayout): THREE.Group {
	const g = new THREE.Group();
	const xl = -2.4;
	const xr = SHOP.x0 - 0.12;
	const z = SHOP_GROUND_Z + 0.08;
	const H = 1.95;
	const open0 = -2.0;
	const open1 = -1.46;
	const frame = toon(BEAM);
	// 바깥 빛: 문틀 뒤에 밝은 판. 위로는 문틀 윗막이에 가려지는 높이까지만
	const lightTex = cached('outdoorLight', () =>
		canvasTexture(256, 384, (c, W, Hh) => {
			const grd = c.createLinearGradient(0, 0, 0, Hh);
			grd.addColorStop(0, '#fff8e6');
			grd.addColorStop(0.6, '#fbe9c4');
			grd.addColorStop(1, '#e9cf9c');
			c.fillStyle = grd;
			c.fillRect(0, 0, W, Hh);
			// 바깥 마당: 아래는 밝은 돌길, 위와 옆은 햇빛 받은 나뭇잎
			c.fillStyle = 'rgba(214,190,150,0.7)';
			c.fillRect(0, Hh * 0.74, W, Hh * 0.26);
			let seed = 7;
			const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
			for (let i = 0; i < 160; i++) {
				const side = rnd();
				const x = side < 0.5 ? rnd() * W * 0.35 : side < 0.85 ? W - rnd() * W * 0.35 : rnd() * W;
				const y = side < 0.85 ? rnd() * Hh * 0.7 : rnd() * Hh * 0.22;
				const g2 = 150 + Math.floor(rnd() * 70);
				c.fillStyle = `rgba(${g2 - 50},${g2},${g2 - 80},0.55)`;
				c.beginPath();
				c.ellipse(x, y, 6 + rnd() * 8, 3 + rnd() * 4, rnd() * Math.PI, 0, Math.PI * 2);
				c.fill();
			}
			for (let i = 0; i < 14; i++) {
				c.fillStyle = 'rgba(255,200,220,0.75)';
				c.beginPath();
				c.arc(rnd() * W, rnd() * Hh * 0.6, 3 + rnd() * 3, 0, Math.PI * 2);
				c.fill();
			}
		}),
	);
	const bw = xr - xl;
	const back = mesh(new THREE.PlaneGeometry(bw + 0.3, 1.5), new THREE.MeshBasicMaterial({ map: lightTex }), false);
	back.position.set((xl + xr) / 2 - 0.15, 0.75, z - 0.7);
	// 문틀 왼쪽 바깥은 벽으로 막는다 (방 옆벽까지)
	const leftWall = mesh(new THREE.BoxGeometry(xl - stage.room.x0 + 0.1, H + 0.12, 0.1), toon(WOOD_D), false);
	leftWall.position.set((stage.room.x0 - 0.1 + xl) / 2, (H + 0.12) / 2, z);
	g.add(leftWall);
	g.add(back);
	// 문간 바닥에 떨어진 햇빛
	const glow = mesh(
		new THREE.PlaneGeometry(open1 - open0 + 0.2, 0.9),
		new THREE.MeshBasicMaterial({ color: '#ffe7b0', transparent: true, opacity: 0.28, depthWrite: false }),
		false,
	);
	glow.rotation.x = -Math.PI / 2;
	glow.position.set((open0 + open1) / 2 + 0.05, 0.02, z + 0.35);
	g.add(glow);
	// 기둥, 윗막이, 문지방
	for (const x of [xl + 0.06, xr - 0.06]) {
		const post = outlined(new THREE.BoxGeometry(0.12, H + 0.12, 0.14), frame, 1.04);
		post.position.set(x, (H + 0.12) / 2, z);
		g.add(post);
	}
	const head = outlined(new THREE.BoxGeometry(bw + 0.12, 0.1, 0.16), frame, 1.03);
	head.position.set((xl + xr) / 2, H + 0.12, z);
	const sill = mesh(new THREE.BoxGeometry(bw, 0.04, 0.16), frame, false);
	sill.position.set((xl + xr) / 2, 0.02, z);
	g.add(head, sill);
	// 양옆으로 밀어 연 격자문 (창호지에 바깥 빛이 비친다)
	const panelTex = cached('entryLattice', () => latticeTexture(192, 768, 3, 12, '#fff1d4', '#6e4126'));
	for (const [p0, p1] of [
		[xl + 0.12, open0],
		[open1, xr - 0.12],
	] as const) {
		const w = p1 - p0;
		const panel = mesh(new THREE.BoxGeometry(w, H - 0.04, 0.04), [frame, frame, frame, frame, new THREE.MeshBasicMaterial({ map: panelTex, color: '#fff6e4' }), frame] as unknown as THREE.Material, false);
		panel.position.set((p0 + p1) / 2, (H - 0.04) / 2 + 0.02, z - 0.04);
		g.add(panel);
	}
	// 문 앞 짚 매트
	const strawMat = mesh(new THREE.PlaneGeometry(0.85, 0.5), toon('#ffffff', { map: strawTexture() }), false);
	strawMat.rotation.x = -Math.PI / 2;
	strawMat.rotation.z = 0.06;
	strawMat.position.set((open0 + open1) / 2 + 0.12, 0.014, z + 0.75);
	g.add(strawMat);
	return g;
}

function strawTexture(): THREE.Texture {
	return cached('straw', () =>
		canvasTexture(256, 160, (c, W, H) => {
			c.fillStyle = '#c99a5a';
			c.fillRect(0, 0, W, H);
			for (let y = 0; y < H; y += 4) {
				c.fillStyle = (y / 4) % 2 ? 'rgba(235,200,140,0.7)' : 'rgba(170,120,60,0.5)';
				c.fillRect(0, y, W, 2);
			}
			c.strokeStyle = '#8a5f2c';
			c.lineWidth = 8;
			c.strokeRect(4, 4, W - 8, H - 8);
		}),
	);
}

/** 손님 뒤 유리창과 그 너머 푸르스름한 주방. 위에서 내려다볼 때는 방을 가리므로 가게를 잡을 때만 켠다 */
function shopBack(stage: StageLayout): THREE.Group {
	const g = new THREE.Group();
	g.name = SHOP_BACK;
	g.visible = false;
	const xa = SHOP.x0;
	const xb = stage.room.x1;
	const cx = (xa + xb) / 2;
	const len = xb - xa;
	const z = SHOP.back;
	const top = SHOP.eaveHigh;
	const y0 = 0.3;
	const h = SHOP.eaveLow - 0.1 - y0;
	const tex = imageTexture(KITCHEN_URL);
	const frac = len / h / 3;
	tex.repeat.set(Math.min(1, frac), 1);
	tex.offset.set((1 - Math.min(1, frac)) / 2, 0);
	// 주방 그림: 형광등 아래 차갑고 조금 어둡게
	const wall = mesh(new THREE.PlaneGeometry(len, h), new THREE.MeshBasicMaterial({ map: tex, color: '#5a6d88' }), false);
	wall.position.set(cx, y0 + h / 2, z - 0.12);
	const base = mesh(new THREE.BoxGeometry(len, y0, 0.08), toon('#ffffff', { map: plankTex(SHOP.red, SHOP.redDark, 16) }), false);
	base.position.set(cx, y0 / 2, z);
	const lintel = mesh(new THREE.BoxGeometry(len, top - (y0 + h) + 0.02, 0.08), toon(SHOP.red), false);
	lintel.position.set(cx, (top + y0 + h) / 2, z);
	g.add(wall, base, lintel);
	// 유리창: 옅은 푸른 유리와 비스듬한 빛줄기, 붉은 창살
	const glassTex = canvasTexture(256, 128, (ctx, W, H) => {
		ctx.clearRect(0, 0, W, H);
		ctx.fillStyle = 'rgba(200,225,255,0.16)';
		ctx.fillRect(0, 0, W, H);
		ctx.fillStyle = 'rgba(255,255,255,0.12)';
		for (const x0 of [60, 180]) {
			ctx.beginPath();
			ctx.moveTo(x0, 0);
			ctx.lineTo(x0 + 22, 0);
			ctx.lineTo(x0 - 18, H);
			ctx.lineTo(x0 - 40, H);
			ctx.fill();
		}
	});
	const glass = mesh(new THREE.PlaneGeometry(len, h), new THREE.MeshBasicMaterial({ map: glassTex, transparent: true, depthWrite: false }), false);
	glass.position.set(cx, y0 + h / 2, z + 0.02);
	g.add(glass);
	const frameMat = toon(SHOP.redDark);
	for (let i = 0; i <= 3; i++) {
		const bar = mesh(new THREE.BoxGeometry(0.05, h, 0.05), frameMat);
		bar.position.set(xa + (len * i) / 3, y0 + h / 2, z + 0.03);
		g.add(bar);
	}
	const sill = mesh(new THREE.BoxGeometry(len, 0.05, 0.12), frameMat);
	sill.position.set(cx, y0, z + 0.04);
	g.add(sill);
	return g;
}

/* ───────────────────────── 텍스처 ───────────────────────── */

const texCache = new Map<string, THREE.Texture>();
function cached(key: string, make: () => THREE.Texture): THREE.Texture {
	if (!texCache.has(key)) texCache.set(key, make());
	return texCache.get(key)!;
}

function boardTexture(len: number): THREE.Texture {
	const t = canvasTexture(512, 128, (c, W, H) => {
		c.fillStyle = '#7e4c2f';
		c.fillRect(0, 0, W, H);
		const n = 16;
		for (let i = 0; i < n; i++) {
			const shade = 0.9 + ((i * 5) % 4) * 0.05;
			c.fillStyle = `rgb(${150 * shade},${94 * shade},${58 * shade})`;
			c.fillRect((i * W) / n + 2, 0, W / n - 4, H);
		}
		c.fillStyle = '#5e3520';
		c.fillRect(0, 0, W, 10);
	});
	t.wrapS = THREE.RepeatWrapping;
	t.repeat.set(Math.max(1, len / 2), 1);
	return t;
}

function plankTexture(len: number): THREE.Texture {
	return cached(`plank:${len}`, () =>
		canvasTexture(256, 512, (c, W, H) => {
			c.fillStyle = '#7a4527';
			c.fillRect(0, 0, W, H);
			const n = 5;
			for (let i = 0; i < n; i++) {
				const shade = 0.88 + ((i * 3) % 4) * 0.05;
				c.fillStyle = `rgb(${176 * shade},${108 * shade},${62 * shade})`;
				c.fillRect((i * W) / n + 2, 0, W / n - 4, H);
				c.strokeStyle = 'rgba(100,55,28,0.25)';
				c.lineWidth = 2;
				for (let s = 0; s < 3; s++) {
					const x = (i * W) / n + 10 + s * 14;
					c.beginPath();
					c.moveTo(x, 0);
					c.bezierCurveTo(x + 8, H * 0.3, x - 8, H * 0.7, x, H);
					c.stroke();
				}
			}
		}),
	);
}

function runnerTexture(): THREE.Texture {
	return cached('runner', () =>
		canvasTexture(128, 512, (c, W, H) => {
			c.fillStyle = '#e8d6b0';
			c.fillRect(0, 0, W, H);
			c.strokeStyle = 'rgba(160,130,90,0.35)';
			c.lineWidth = 1;
			for (let y = 0; y < H; y += 4) {
				c.beginPath();
				c.moveTo(0, y);
				c.lineTo(W, y);
				c.stroke();
			}
			c.strokeStyle = '#c0483f';
			c.setLineDash([6, 4]);
			c.lineWidth = 3;
			c.strokeRect(10, 10, W - 20, H - 20);
		}),
	);
}

function wovenTexture(a: string, b: string): THREE.Texture {
	return cached(`woven:${a}:${b}`, () =>
		canvasTexture(64, 64, (c, W, H) => {
			c.fillStyle = a;
			c.fillRect(0, 0, W, H);
			c.fillStyle = b;
			const s = 8;
			for (let y = 0; y < H; y += s)
				for (let x = 0; x < W; x += s) if (((x + y) / s) % 2 === 0) c.fillRect(x + 1, y + 1, s - 2, s - 2);
		}),
	);
}

function doilyTexture(): THREE.Texture {
	return cached('doily', () => doilyCanvas());
}
function doilyCanvas(): THREE.Texture {
	return canvasTexture(256, 256, (c, W, H) => {
		const cx = W / 2;
		const cy = H / 2;
		c.clearRect(0, 0, W, H);
		c.fillStyle = '#fffdf6';
		c.beginPath();
		const n = 24;
		for (let i = 0; i <= n * 8; i++) {
			const a = (i / (n * 8)) * Math.PI * 2;
			const r = 112 + Math.abs(Math.sin(a * n * 0.5)) * 12;
			const x = cx + Math.cos(a) * r;
			const y = cy + Math.sin(a) * r;
			if (i === 0) c.moveTo(x, y);
			else c.lineTo(x, y);
		}
		c.fill();
		// 구멍 무늬
		c.globalCompositeOperation = 'destination-out';
		for (const [rr, k, s] of [
			[100, 24, 5],
			[78, 18, 6],
			[55, 12, 5],
		] as const)
			for (let i = 0; i < k; i++) {
				const a = (i / k) * Math.PI * 2;
				c.beginPath();
				c.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, s, 0, Math.PI * 2);
				c.fill();
			}
		c.globalCompositeOperation = 'source-over';
	});
}

/** 격자 (창살, 문, 햇살) */
function latticeTexture(w: number, h: number, cols: number, rows: number, fill: string, line: string, gapsOnly = false): THREE.Texture {
	return canvasTexture(w, h, (c, W, H) => {
		c.clearRect(0, 0, W, H);
		if (gapsOnly) {
			c.fillStyle = fill;
			const gw = W / cols;
			const gh = H / rows;
			for (let i = 0; i < cols; i++)
				for (let j = 0; j < rows; j++) {
					if (i % 4 === 3) continue;
					c.fillRect(i * gw + 3, j * gh + 3, gw - 6, gh - 6);
				}
			return;
		}
		c.fillStyle = fill;
		c.fillRect(0, 0, W, H);
		c.strokeStyle = line;
		c.lineWidth = 6;
		for (let i = 0; i <= cols; i++) {
			c.beginPath();
			c.moveTo((i * W) / cols, 0);
			c.lineTo((i * W) / cols, H);
			c.stroke();
		}
		for (let j = 0; j <= rows; j++) {
			c.beginPath();
			c.moveTo(0, (j * H) / rows);
			c.lineTo(W, (j * H) / rows);
			c.stroke();
		}
		c.lineWidth = 16;
		c.strokeRect(0, 0, W, H);
	});
}
