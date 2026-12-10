import * as THREE from 'three';
import { CHAIR_HEIGHT, STOOL_HEIGHT, TABLE_HEIGHT, type Seat, type StageLayout } from '../stage/layout';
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

const WOOD = '#a8693f';
const WOOD_D = '#7d4a2c';
const WALL = '#f4e4c6';
const WALL_H = 4.2;
const SIDE_H = 1.2;
const DOOR_Z = 4.3;
const DOOR_W = 0.95;

/** 다방 한 칸. 배치는 stage/layout.ts의 좌표를 그대로 따른다 */
export function buildRoom(stage: StageLayout): THREE.Group {
	const g = new THREE.Group();
	g.name = 'room';
	const { x0, x1, z0, z1 } = stage.room;
	const w = x1 - x0;
	const d = z1 - z0;
	const cz = (z0 + z1) / 2;

	// 바닥
	const floorTex = canvasTexture(512, 1024, (c, W, H) => {
		c.fillStyle = '#c9965f';
		c.fillRect(0, 0, W, H);
		const plank = 64;
		let k = 0;
		for (let x = 0; x < W; x += plank) {
			for (let y = -((x / plank) % 2) * 160; y < H; y += 320) {
				const shade = 0.92 + (((k++ * 37) % 13) / 13) * 0.12;
				c.fillStyle = `rgb(${201 * shade},${150 * shade},${95 * shade})`;
				c.fillRect(x + 2, y + 2, plank - 4, 316);
			}
		}
		c.strokeStyle = 'rgba(90,55,30,0.35)';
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

	// 문 밖 디딤돌 (들어오기 전에 허공에 떠 보이지 않게)
	const step = mesh(new THREE.BoxGeometry(1.2, 0.04, 1.2), toon('#b9a48c'), false);
	step.position.set(x0 - 0.6, -0.02, DOOR_Z);
	g.add(step);

	// 벽
	const wallMat = toon(WALL);
	const wainMat = toon('#8a5a3b');
	const back = mesh(new THREE.BoxGeometry(w + 0.3, WALL_H, 0.15), wallMat);
	back.position.set(0, WALL_H / 2, z0 - 0.07);
	g.add(back);
	const backWain = mesh(new THREE.BoxGeometry(w + 0.3, 0.6, 0.18), wainMat);
	backWain.position.set(0, 0.3, z0 - 0.05);
	g.add(backWain);

	const sideWall = (x: number, za: number, zb: number) => {
		const len = zb - za;
		const wall = mesh(new THREE.BoxGeometry(0.15, SIDE_H, len), wallMat);
		wall.position.set(x, SIDE_H / 2, (za + zb) / 2);
		const wain = mesh(new THREE.BoxGeometry(0.18, 0.35, len), wainMat);
		wain.position.set(x, 0.175, (za + zb) / 2);
		g.add(wall, wain);
	};
	// 왼쪽 벽은 문 자리를 비운다
	sideWall(x0 - 0.07, z0, DOOR_Z - DOOR_W / 2);
	sideWall(x0 - 0.07, DOOR_Z + DOOR_W / 2, z1);
	sideWall(x1 + 0.07, z0, z1);

	// 가까이 잡을 때만 보이는 높은 옆벽 (위에서 내려다볼 때는 가리지 않게 숨긴다)
	const upper = new THREE.Group();
	upper.name = 'upperWalls';
	upper.visible = false;
	for (const x of [x0 - 0.07, x1 + 0.07]) {
		const wall = mesh(new THREE.BoxGeometry(0.15, WALL_H - SIDE_H, d), wallMat, false);
		wall.position.set(x, SIDE_H + (WALL_H - SIDE_H) / 2, cz);
		const rail = mesh(new THREE.BoxGeometry(0.2, 0.06, d), wainMat, false);
		rail.position.set(x, SIDE_H, cz);
		upper.add(wall, rail);
		// 작은 액자
		for (const [z, col] of [
			[-2.6, '#f6d6e8'],
			[-0.2, '#cfe9d8'],
			[2.0, '#ffe2c4'],
		] as const) {
			const fr = mesh(new THREE.BoxGeometry(0.04, 0.42, 0.34), toon('#7a4a2e'), false);
			const pic = mesh(new THREE.BoxGeometry(0.05, 0.32, 0.24), toon(col), false);
			fr.position.set(x - Math.sign(x) * 0.08, 1.75, z);
			pic.position.set(x - Math.sign(x) * 0.09, 1.75, z);
			upper.add(fr, pic);
		}
	}
	g.add(upper);

	// 문틀과 바깥으로 열린 문
	const frameMat = toon('#6b3f26');
	for (const s of [-1, 1]) {
		const post = mesh(new THREE.BoxGeometry(0.2, SIDE_H + 0.15, 0.08), frameMat);
		post.position.set(x0 - 0.07, (SIDE_H + 0.15) / 2, DOOR_Z + s * (DOOR_W / 2 + 0.02));
		g.add(post);
	}
	const lintel = mesh(new THREE.BoxGeometry(0.2, 0.1, DOOR_W + 0.12), frameMat);
	lintel.position.set(x0 - 0.07, SIDE_H + 0.1, DOOR_Z);
	g.add(lintel);
	const leaf = new THREE.Group();
	const leafBody = mesh(new THREE.BoxGeometry(0.06, 1.1, DOOR_W - 0.05), frameMat);
	leafBody.position.set(0, 0.55, (DOOR_W - 0.05) / 2);
	const leafWin = mesh(new THREE.BoxGeometry(0.07, 0.34, 0.46), flat('#bfe6ff'), false);
	leafWin.position.set(0, 0.8, (DOOR_W - 0.05) / 2);
	leaf.add(leafBody, leafWin);
	leaf.position.set(x0 - 0.1, 0, DOOR_Z + DOOR_W / 2);
	leaf.rotation.y = -1.25; // 바깥으로 열려 있다
	g.add(leaf);
	const mat = mesh(new THREE.PlaneGeometry(0.8, 1.0), toon('#9c3b35'), false);
	mat.rotation.x = -Math.PI / 2;
	mat.position.set(x0 + 0.45, 0.012, DOOR_Z);
	g.add(mat);

	// 창문과 햇살
	for (const x of [-1.6, 0, 1.6]) {
		const wy = 1.5;
		const frame = mesh(new THREE.BoxGeometry(1.05, 1.3, 0.08), toon('#7a4a2e'));
		frame.position.set(x, wy, z0 + 0.02);
		const glass = mesh(new THREE.PlaneGeometry(0.9, 1.14), flat('#bfe6ff'), false);
		glass.position.set(x, wy, z0 + 0.065);
		const barV = mesh(new THREE.BoxGeometry(0.05, 1.14, 0.03), toon('#7a4a2e'), false);
		barV.position.set(x, wy, z0 + 0.08);
		const barH = mesh(new THREE.BoxGeometry(0.9, 0.05, 0.03), toon('#7a4a2e'), false);
		barH.position.set(x, wy, z0 + 0.08);
		const sun = mesh(
			new THREE.PlaneGeometry(1.4, 1.6),
			new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.25, depthWrite: false }),
			false,
		);
		sun.rotation.x = -Math.PI / 2;
		sun.position.set(x + 0.15, 0.011, z0 + 1.5);
		g.add(frame, glass, barV, barH, sun);
	}

	// 간판
	const signTex = canvasTexture(512, 160, (c, W, H) => {
		c.fillStyle = '#5a3424';
		c.fillRect(0, 0, W, H);
		c.strokeStyle = '#e8c27a';
		c.lineWidth = 8;
		c.strokeRect(10, 10, W - 20, H - 20);
		c.fillStyle = '#ffe7b0';
		c.font = `bold 92px ${FONT}`;
		c.textAlign = 'center';
		c.textBaseline = 'middle';
		c.fillText('궁합다방', W / 2, H / 2 + 6);
	});
	const sign = mesh(new THREE.PlaneGeometry(1.2, 0.375), new THREE.MeshBasicMaterial({ map: signTex }), false);
	sign.position.set(0, 2.75, z0 + 0.04);
	sign.scale.setScalar(1.25);
	g.add(sign);

	// 화분
	for (const [x, z] of [
		[-2.15, -4.7],
		[2.15, -4.7],
		[-2.2, 1.95],
		[2.2, 1.95],
	] as const)
		g.add(plant(x, z));

	// 미팅 테이블
	const mt = stage.meeting.table;
	const mlen = mt.z1 - mt.z0;
	const mcz = (mt.z0 + mt.z1) / 2;
	const top = outlined(new THREE.BoxGeometry(mt.width, 0.07, mlen), toon(WOOD), 1.02);
	top.position.set(mt.x, TABLE_HEIGHT, mcz);
	g.add(top);
	for (const [lx, lz] of [
		[-1, -1],
		[1, -1],
		[-1, 1],
		[1, 1],
	] as const) {
		const leg = mesh(new THREE.BoxGeometry(0.07, TABLE_HEIGHT, 0.07), toon(WOOD_D));
		leg.position.set(mt.x + lx * (mt.width / 2 - 0.09), TABLE_HEIGHT / 2, mcz + lz * (mlen / 2 - 0.12));
		g.add(leg);
	}
	const runner = mesh(new THREE.BoxGeometry(0.36, 0.005, mlen - 0.2), toon('#d94f4f'), false);
	runner.position.set(mt.x, TABLE_TOP + 0.002, mcz);
	g.add(runner);
	// 가운데 작은 꽃병 두 개
	for (const z of [mt.z0 + 0.35, mt.z1 - 0.35]) g.add(vase(mt.x, z));

	// 커플석 둥근 탁자
	for (const t of stage.coupleTables) {
		const ttop = outlined(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 28), toon(WOOD), 1.03);
		ttop.position.set(t.center.x, TABLE_HEIGHT, t.center.z);
		const leg = mesh(new THREE.CylinderGeometry(0.05, 0.05, TABLE_HEIGHT, 10), toon(WOOD_D));
		leg.position.set(t.center.x, TABLE_HEIGHT / 2, t.center.z);
		const base = mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.04, 16), toon(WOOD_D));
		base.position.set(t.center.x, 0.02, t.center.z);
		g.add(ttop, leg, base, vase(t.center.x, t.center.z - 0.22));
	}

	// 의자
	for (const seat of stage.seats.values()) {
		if (seat.kind === 'chair') g.add(chair(seat));
		else g.add(stool(seat));
	}

	// 짜장면 카운터
	g.add(counter(stage));

	return g;
}

function plant(x: number, z: number): THREE.Group {
	const g = new THREE.Group();
	const pot = outlined(new THREE.CylinderGeometry(0.18, 0.13, 0.28, 16), toon('#d9795a'), 1.05);
	pot.position.y = 0.14;
	g.add(pot);
	const leafMat = toon('#6fbf73');
	for (const [lx, ly, lz, r] of [
		[0, 0.5, 0, 0.2],
		[0.12, 0.42, 0.06, 0.15],
		[-0.12, 0.44, -0.04, 0.15],
		[0.02, 0.66, 0.02, 0.13],
	] as const) {
		const l = outlined(new THREE.SphereGeometry(r, 16, 12), leafMat, 1.07);
		l.position.set(lx, ly, lz);
		g.add(l);
	}
	g.position.set(x, 0, z);
	return g;
}

function vase(x: number, z: number): THREE.Group {
	const g = new THREE.Group();
	const v = outlined(new THREE.CylinderGeometry(0.035, 0.045, 0.12, 12), toon('#9fd3e6'), 1.1);
	v.position.y = 0.06;
	const fl = outlined(new THREE.SphereGeometry(0.045, 10, 8), toon('#ff8fab'), 1.1);
	fl.position.y = 0.16;
	g.add(v, fl);
	g.position.set(x, TABLE_TOP, z);
	return g;
}

function chair(seat: Seat): THREE.Group {
	const g = new THREE.Group();
	const s = outlined(new THREE.BoxGeometry(0.42, 0.06, 0.42), toon(WOOD), 1.04);
	s.position.y = CHAIR_HEIGHT;
	const back = outlined(new THREE.BoxGeometry(0.42, 0.4, 0.06), toon(WOOD_D), 1.04);
	back.position.set(0, CHAIR_HEIGHT + 0.22, -0.2);
	g.add(s, back);
	for (const [lx, lz] of [
		[-0.17, -0.17],
		[0.17, -0.17],
		[-0.17, 0.17],
		[0.17, 0.17],
	] as const) {
		const leg = mesh(new THREE.CylinderGeometry(0.025, 0.025, CHAIR_HEIGHT, 8), toon(WOOD_D));
		leg.position.set(lx, CHAIR_HEIGHT / 2, lz);
		g.add(leg);
	}
	g.position.set(seat.seat.x, 0, seat.seat.z);
	g.rotation.y = seat.yaw + seatCheat(seat);
	return g;
}

function stool(seat: Seat): THREE.Group {
	const g = new THREE.Group();
	const s = outlined(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 18), toon('#d33f3f'), 1.04);
	s.position.y = STOOL_HEIGHT;
	const leg = mesh(new THREE.CylinderGeometry(0.03, 0.03, STOOL_HEIGHT, 8), toon('#9aa3ad'));
	leg.position.y = STOOL_HEIGHT / 2;
	const ring = mesh(new THREE.TorusGeometry(0.12, 0.012, 6, 18), toon('#9aa3ad'));
	ring.rotation.x = Math.PI / 2;
	ring.position.y = 0.16;
	const foot = mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.03, 16), toon('#9aa3ad'));
	foot.position.y = 0.015;
	g.add(s, leg, ring, foot);
	g.position.set(seat.seat.x, 0, seat.seat.z);
	return g;
}

function counter(stage: StageLayout): THREE.Group {
	const g = new THREE.Group();
	const c = stage.counter;
	const cw = c.x1 - c.x0;
	const cd = c.z1 - c.z0;
	const cx = (c.x0 + c.x1) / 2;
	const cz = (c.z0 + c.z1) / 2;
	const body = outlined(new THREE.BoxGeometry(cw, c.height, cd), toon('#b23a3a'), 1.015);
	body.position.set(cx, c.height / 2, cz);
	const top = outlined(new THREE.BoxGeometry(cw + 0.08, 0.05, cd + 0.14), toon('#e9e1d3'), 1.015);
	top.position.set(cx, c.height + 0.02, cz - 0.02);
	g.add(body, top);
	// 카메라 쪽 앞면 글씨
	const tex = canvasTexture(640, 120, (ctx, W, H) => {
		ctx.fillStyle = '#b23a3a';
		ctx.fillRect(0, 0, W, H);
		ctx.fillStyle = '#ffe7b0';
		ctx.font = `bold 72px ${FONT}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText('짜 장 면', W / 2, H / 2 + 4);
	});
	const label = mesh(new THREE.PlaneGeometry(1.15, 0.22), new THREE.MeshBasicMaterial({ map: tex }), false);
	label.position.set(cx, c.height * 0.55, c.z1 + 0.005);
	g.add(label);
	// 카운터 위 형광등 빛
	const glow = new THREE.PointLight('#cfe8ff', 2.2, 3.5, 1.5);
	glow.position.set(cx, 1.45, c.z0 - 0.3);
	g.add(glow);
	// 단무지 통, 양념통
	const jar = outlined(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 14), toon('#ffd93b'), 1.08);
	jar.position.set(c.x1 - 0.18, c.height + 0.12, cz);
	const shaker = outlined(new THREE.CylinderGeometry(0.03, 0.035, 0.12, 10), toon('#e85d5d'), 1.1);
	shaker.position.set(c.x0 + 0.15, c.height + 0.11, cz);
	g.add(jar, shaker);
	return g;
}
