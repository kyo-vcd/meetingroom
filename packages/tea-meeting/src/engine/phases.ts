import { TABLE_HEIGHT } from '../stage/layout';
import { avoidGazeChance, gazeHold, reactionDelay, reactionScale, walkSpeed } from '../motion/personality';
import type { Character } from './character';
import { rankFor } from '../script';
import { DELIVERY_ID, join, sleep, until, type Co, type Task, type World } from './world';

/** 여섯 단계를 차례로 진행한다. 매칭은 사주 점수로 정해져 있고, 연출은 그것을 보여 준다 */
export function* runMeeting(w: World): Co {
	yield* entrance(w);
	yield* intro(w);
	yield* compat(w);
	yield* reveal(w);
	yield* move(w);
	yield* ending(w);
	w.setPhase('done');
	w.finished = true;
}

const TEA_COLORS = ['#cfe9d8', '#ffe2c4', '#f6d6e8'];

// ---------- 1. 입장 ----------

function* entrance(w: World): Co {
	w.setPhase('entrance');
	w.camera = 'overview';
	const order = w.rng.shuffle(w.ids);
	const tasks: Task[] = [];
	const outside = w.stage.nodes.get(w.stage.outsideNode)!.p;
	for (let i = 0; i < order.length; i++) {
		yield* sleep(w, i === 0 ? 0.5 : w.rng.range(0.7, 1.4));
		// 앞사람이 문간을 지나간 뒤에 들어온다
		const prev = i > 0 ? w.ch(order[i - 1]!) : null;
		if (prev) yield* until(() => Math.hypot(prev.pos.x - outside.x, prev.pos.z - outside.z) > 1.6);
		tasks.push(w.spawn(enterOne(w, w.ch(order[i]!))));
	}
	yield* join(tasks);
	yield* sleep(w, 0.8);
}

function* enterOne(w: World, ch: Character): Co {
	ch.visible = true;
	ch.walkTo(w.stage.doorNode);
	yield* until(() => ch.idle);
	w.log('enter', { id: ch.id });
	// 먼저 앉은 사람들이 들어오는 사람을 힐끔 본다
	for (const o of w.ids.map((id) => w.ch(id))) {
		if (o === ch || !o.seat) continue;
		const hold = o.rng.chance(avoidGazeChance(o.personality)) ? 0.4 : gazeHold(o.personality) * 0.7;
		o.later(reactionDelay(o.personality, o.rng), () => o.look({ kind: 'char', id: ch.id }, hold));
	}
	if (ch.personality.shyness >= 0.6) {
		ch.play('hesitate');
		ch.look({ kind: 'point', x: 0, y: 0.6, z: 0 }, 1.2);
		ch.wait(1.0);
	} else if (ch.personality.boldness < 0.7) {
		ch.look({ kind: 'point', x: 0, y: 0.6, z: -1 }, 0.8);
		ch.wait(0.3);
	}
	ch.goSit(w.meetingSeat.get(ch.id)!, w);
	yield* until(() => ch.idle);
	ch.setMood(ch.personality.shyness >= 0.6 ? 'neutral' : 'smile');
}

// ---------- 2. 자기소개 ----------

function* intro(w: World): Co {
	w.setPhase('intro');
	w.camera = 'meeting';
	const bySeat = (ids: string[]) => [...ids].sort((a, b) => w.meetingSeat.get(a)!.localeCompare(w.meetingSeat.get(b)!));
	const m = bySeat(w.sideIds('left'));
	const f = bySeat(w.sideIds('right'));
	const order: string[] = [];
	for (let i = 0; i < Math.max(m.length, f.length); i++) {
		if (m[i]) order.push(m[i]!);
		if (f[i]) order.push(f[i]!);
	}
	for (const id of order) {
		const sp = w.ch(id);
		const p = w.participants.get(id)!;
		w.focus = [id];
		for (const o of order.map((x) => w.ch(x))) {
			if (o === sp) continue;
			const dreamy = o.personality.restlessness >= 0.6 && o.rng.chance(0.35);
			o.later(o.rng.range(0.05, 0.5) + 0.3 * o.personality.shyness, () => {
				if (dreamy) o.look({ kind: 'point', x: o.pos.x * 0.5, y: 1.4, z: w.stage.window.z }, 1.6);
				else o.look({ kind: 'char', id }, 2.4);
			});
			if (o.rng.chance(0.35 + 0.4 * o.personality.expressiveness)) {
				o.later(o.rng.range(1.0, 2.0), () => o.play(o.rng.chance(0.5) ? 'nod' : 'laugh', { scale: reactionScale(o.personality) }));
			}
		}
		sp.play('talk', { dur: 2.6, scale: reactionScale(sp.personality) });
		sp.say(p.intro ?? `안녕하세요, ${p.name}입니다. 잘 부탁드려요!`, 2.9);
		yield* sleep(w, 3.1);
		sp.express('smile', 1.2);
		yield* sleep(w, 0.35);
	}
	w.focus = null;
	yield* sleep(w, 0.5);
}

// ---------- 3. 궁합 공개 ----------

function* compat(w: World): Co {
	w.setPhase('compat');
	w.ui.compat.visible = true;
	w.ui.compat.revealed = 0;
	yield* sleep(w, 0.6);
	for (const [m, f] of w.ui.compat.pairs) {
		yield* sleep(w, 0.8);
		w.ui.compat.revealed++;
		const s = w.score(m, f);
		const a = w.ch(m);
		const b = w.ch(f);
		if (s >= 70) {
			for (const [x, y] of [
				[a, b],
				[b, a],
			] as const) {
				const shy = x.rng.chance(avoidGazeChance(x.personality) + 0.2);
				x.later(reactionDelay(x.personality, x.rng), () => {
					x.look({ kind: 'char', id: y.id }, shy ? 0.45 : gazeHold(x.personality) * 0.6);
					x.express(shy ? 'shy' : 'smile', 1.6);
					x.blushTarget = shy ? 0.9 : 0.5;
					x.later(2.2, () => (x.blushTarget = 0));
					if (shy) x.later(0.5, () => x.look({ kind: 'point', x: x.pos.x * 0.6, y: TABLE_HEIGHT, z: x.pos.z }, 0.8));
				});
			}
			// 같은 쪽의 다른 사람은 그쪽을 본다
			for (const o of w.ids.map((id) => w.ch(id))) {
				if (o === a || o === b || !o.rng.chance(0.45)) continue;
				const target = w.side(o.id) === 'left' ? b : a;
				o.later(reactionDelay(o.personality, o.rng) + 0.2, () => o.look({ kind: 'char', id: target.id }, 0.8));
			}
		} else if (s <= 20) {
			const x = a.rng.chance(0.5) ? a : b;
			x.later(reactionDelay(x.personality, x.rng), () => x.play(x.rng.chance(0.5) ? 'shrug' : 'sip', { scale: reactionScale(x.personality) }));
			const y = x === a ? b : a;
			if (y.rng.chance(0.5)) y.later(0.4, () => y.play('awkwardLaugh', { dur: 1.1 }));
		} else if (a.rng.chance(0.3)) {
			a.later(0.2, () => a.look({ kind: 'char', id: f }, 0.6));
		}
		// 한 사람의 점수가 다 나오면 그 사람은 1위를 본다
		const row = w.ui.compat.pairs.filter(([, r]) => r === f);
		if (row[row.length - 1]![0] === m) {
			const top = rankFor(w.script, f)[0];
			if (top) b.later(0.5, () => b.look({ kind: 'char', id: top }, 1.0));
			yield* sleep(w, 0.5);
		}
	}
	yield* sleep(w, 1.4);
	w.ui.compat.visible = false;
}

// ---------- 4. 매칭 발표 ----------

/** 오른쪽 사람마다 궁합 1위인 왼쪽 사람에게 화살을 쏜다. 점수가 낮은 매칭부터, 가장 높은 매칭을 마지막에 */
function* reveal(w: World): Co {
	w.setPhase('reveal');
	w.ui.arrows = [];
	const right = w.sideIds('right');
	const best = (r: string) => {
		const h = rankFor(w.script, r)[0];
		return h ? w.score(h, r) : -1;
	};
	const order = [...right].sort((a, b) => best(a) - best(b));
	const got: Record<string, string[]> = Object.fromEntries(w.ids.map((id) => [id, [] as string[]]));
	yield* sleep(w, 0.6);
	for (const from of order) {
		const c = w.ch(from);
		const to = w.outcome.matchOf[from];
		yield* sleep(w, 0.45);
		if (!to) {
			// 누구와도 점수가 모자랐다
			const top = rankFor(w.script, from)[0];
			if (top) c.look({ kind: 'char', id: top }, 1.0);
			c.play('sigh');
			c.showEmote('cloud', 3.5);
			c.setMood('sad');
			w.log('unmatched', { id: from });
			yield* sleep(w, 1.6);
			continue;
		}
		const t = w.ch(to);
		c.look({ kind: 'char', id: to }, 2.2);
		c.play('throwHeart', { scale: reactionScale(c.personality) });
		yield* sleep(w, 0.25);
		w.ui.arrows.push({ from, to, t0: w.time, dur: 0.9, mutual: true });
		w.log('arrow', { from, to, score: w.score(to, from) });
		yield* sleep(w, 0.9);
		got[to]!.push(from);
		const already = got[to]!.length - 1;

		// 받은 사람의 반응
		t.later(reactionDelay(t.personality, t.rng) * 0.6, () => {
			t.look({ kind: 'char', id: from }, 1.4);
			if (already > 0) t.play('surprise', { scale: reactionScale(t.personality) * 1.2 });
			else if (t.personality.shyness >= 0.5) {
				t.play('coverMouth');
				t.blushTarget = 0.9;
				t.later(2.5, () => (t.blushTarget = 0.2));
			} else t.play('surprise', { scale: reactionScale(t.personality) });
			t.showEmote(already > 0 ? 'sparkle' : 'exclaim', already > 0 ? 2.4 : 1.0);
		});
		yield* sleep(w, 0.45);
		const ha = c.headPos();
		const hb = t.headPos();
		w.ui.bursts.push({ x: (ha.x + hb.x) / 2, y: Math.max(ha.y, hb.y) + 0.35, z: (ha.z + hb.z) / 2, t0: w.time });
		for (const [x, y] of [
			[c, t],
			[t, c],
		] as const) {
			x.later(x.rng.range(0, 0.25), () => {
				x.look({ kind: 'char', id: y.id }, 3);
				x.play(x.personality.expressiveness >= 0.6 ? 'clap' : 'laugh', { scale: reactionScale(x.personality) });
				x.express('happy', 3);
				x.showEmote('heart', 3);
				x.blushTarget = 0.7;
			});
		}
		// 먼저 매칭된 사람들은 새로 온 사람을 쳐다본다
		for (const r of got[to]!.slice(0, -1).map((id) => w.ch(id))) {
			r.later(r.rng.range(0.4, 0.9), () => {
				r.look({ kind: 'char', id: from }, 1.0);
				r.play('awkwardLaugh');
				r.showEmote('sweat', 1.6);
			});
		}
		w.log('match', { host: to, guest: from });
		yield* sleep(w, 1.2);
	}

	// 아무와도 매칭되지 않은 왼쪽 사람
	yield* sleep(w, 0.6);
	for (const id of w.sideIds('left')) {
		if (got[id]!.length) continue;
		const ch = w.ch(id);
		ch.later(ch.rng.range(0.1, 0.7), () => {
			ch.play('sigh');
			ch.showEmote('cloud', 3.5);
			ch.setMood('sad');
		});
	}
	yield* sleep(w, 3.0);
}

// ---------- 6. 이동 ----------

function* move(w: World): Co {
	w.setPhase('move');
	w.camera = 'overview';
	w.ui.arrows = [];
	const tasks: Task[] = [];
	const tables = w.stage.teaTables;
	// 탁자가 셋이면 양옆 탁자부터 채운다 (창가 안쪽 탁자는 마지막)
	const tableOrder = tables.length === 3 ? [0, 2, 1] : tables.map((_, i) => i);
	w.outcome.groups.forEach((g, i) => {
		const table = tables[tableOrder[i]!]!;
		const color = TEA_COLORS[i % TEA_COLORS.length]!;
		for (const seatId of table.seats) {
			const s = w.stage.seats.get(seatId)!.seat;
			const dx = s.x - table.center.x;
			const dz = s.z - table.center.z;
			const d = Math.hypot(dx, dz);
			w.props.teaCups.push({ x: table.center.x + (dx / d) * 0.24, z: table.center.z + (dz / d) * 0.24 + 0.04, seat: seatId, color, t: w.time });
		}
		tasks.push(w.spawn(groupGo(w, w.ch(g.host), g.guests.map((id) => w.ch(id)), table.seats)));
	});
	const stools = stoolsFor(w.outcome.solos.length).map((i) => w.stage.stools[i]!);
	// 문에서 먼 사람부터 앉도록 x 큰 자리부터 나눈다
	const solos = [...w.outcome.solos];
	const pairs = solos.map((id, i) => [id, stools[i]!] as const);
	pairs.forEach(([id, stool], i) => tasks.push(w.spawn(soloGo(w, w.ch(id), stool, 0.6 + i * 0.35))));
	tasks.push(w.spawn(delivery(w, stools)));
	yield* join(tasks);
	yield* sleep(w, 0.6);
}

/** 솔로는 한 칸씩 띄워 앉는다 */
export function stoolsFor(n: number): number[] {
	const pref = [1, 3, 5, 0, 2, 4];
	return pref.slice(0, n).sort((a, b) => a - b);
}

function* groupGo(w: World, host: Character, guests: Character[], seats: string[]): Co {
	yield* sleep(w, host.rng.range(0.2, 0.8));
	const first = guests[0]!;
	// 대담한 쪽이 먼저 손을 내민다
	const [bold, other] = host.personality.boldness >= first.personality.boldness ? [host, first] : [first, host];
	bold.look({ kind: 'char', id: other.id }, 1.2);
	bold.play('offerHand');
	yield* sleep(w, 0.6);
	other.look({ kind: 'char', id: bold.id }, 0.8);
	other.express('shy', 1.2);
	bold.standUp();
	yield* sleep(w, bold.rng.range(0.2, 0.4));
	other.standUp();
	const all = [host, ...guests];
	// 다 같이 같은 속도로 걷는다
	const common = Math.min(...all.map((c) => walkSpeed(c.personality, 'normal')));
	all.forEach((ch, k) => {
		if (k >= 2) {
			ch.wait(0.3 * (k - 1));
			ch.standUp();
		}
		ch.setMood('happy');
		ch.goSit(seats[k]!, w, { gait: 'normal', speedMul: common / walkSpeed(ch.personality, 'normal') });
		ch.then(() => {
			const look = k === 0 ? guests[0]! : host;
			ch.look({ kind: 'char', id: look.id }, 1.5);
			ch.setMood('smile');
		});
	});
	yield* until(() => all.every((c) => c.idle));
}

function* soloGo(w: World, ch: Character, stool: string, delay: number): Co {
	yield* sleep(w, delay + ch.rng.range(0, 0.3));
	ch.standUp();
	yield* until(() => ch.idle);
	ch.play('sigh');
	yield* sleep(w, 0.5);
	const table = w.stage.teaTables[0];
	ch.goSit(stool, w, {
		gait: 'sad',
		onHalf: table ? (c) => c.look({ kind: 'point', x: table.center.x, y: 0.9, z: table.center.z }, 1.2) : undefined,
	});
	yield* until(() => ch.idle);
	ch.setMood('sad');
	ch.showEmote('cloud', 1e9);
}

function* delivery(w: World, stools: string[]): Co {
	const npc = w.ch(DELIVERY_ID);
	yield* sleep(w, 1.6);
	npc.visible = true;
	npc.carry = 'box';
	npc.setMood('happy');
	npc.walkTo(w.stage.doorNode);
	yield* until(() => npc.idle);
	if (stools.length === 0) {
		npc.walkTo(w.stage.deliverySpots[1]!);
		yield* until(() => npc.idle);
		npc.turnTo(Math.PI);
		yield* until(() => npc.idle);
		npc.play('lookAround');
		npc.say('어… 아무도 안 시켰나?', 2.2);
		yield* sleep(w, 1.8);
		npc.play('scratchHead');
		npc.express('blank', 1.6);
		yield* sleep(w, 1.4);
	} else {
		const order = [...stools].sort((a, b) => w.stage.seats.get(a)!.seat.x - w.stage.seats.get(b)!.seat.x);
		for (const stool of order) {
			const i = w.stage.stools.indexOf(stool);
			npc.walkTo(w.stage.deliverySpots[i]!);
			npc.turnTo(Math.PI);
			yield* until(() => npc.idle);
			npc.play('putDown');
			yield* sleep(w, 0.45);
			const s = w.stage.seats.get(stool)!;
			w.props.bowls.push({ x: s.seat.x, z: w.stage.counter.z0 + 0.12, stool, t: w.time });
			w.log('bowl', { stool });
			yield* sleep(w, 0.5);
		}
		npc.say('짜장면 왔습니다~', 1.8);
		npc.play('bow');
		yield* sleep(w, 1.2);
	}
	npc.walkTo(w.stage.outsideNode);
	yield* until(() => npc.idle);
	npc.visible = false;
	npc.carry = null;
}

// ---------- 7. 엔딩 ----------

function* ending(w: World): Co {
	w.setPhase('ending');
	const dur = 15;
	const end = w.time + dur;
	const tasks: Task[] = [];
	for (const g of w.outcome.groups) for (const id of [g.host, ...g.guests]) tasks.push(w.spawn(teaLoop(w, w.ch(id), end)));
	for (const id of w.outcome.solos) tasks.push(w.spawn(noodleLoop(w, w.ch(id), end)));
	tasks.push(w.spawn(endingCamera(w, end)));
	yield* join(tasks);
}

/** 세로 화면이라 한 번에 한 탁자, 솔로는 둘씩 잡고 돌아가며 보여 준 뒤 전체로 빠진다 */
function* endingCamera(w: World, end: number): Co {
	const subjects: { shot: 'tea' | 'counter'; ids: string[] }[] = w.outcome.groups.map((g) => ({ shot: 'tea' as const, ids: [g.host, ...g.guests] }));
	const solos = [...w.outcome.solos].sort((a, b) => w.ch(a).pos.x - w.ch(b).pos.x);
	const groups: string[][] = [];
	for (let i = 0; i < solos.length; i += 2) groups.push(solos.slice(i, i + 2));
	// 찻자리와 솔로를 번갈아
	const counter = groups.map((ids) => ({ shot: 'counter' as const, ids }));
	const order: typeof subjects = [];
	for (let i = 0; i < Math.max(subjects.length, counter.length); i++) {
		if (subjects[i]) order.push(subjects[i]!);
		if (counter[i]) order.push(counter[i]!);
	}
	const finale = 3.5;
	const each = Math.max(2.4, (end - w.time - finale) / Math.max(order.length, 1));
	for (const s of order) {
		if (w.time + 1.5 > end - finale) break;
		w.camera = s.shot;
		w.focus = s.ids;
		yield* sleep(w, each);
	}
	w.focus = null;
	w.camera = 'overview';
	yield* until(() => w.time >= end);
}

function* teaLoop(w: World, ch: Character, end: number): Co {
	const loves = w.matchesOf(ch.id);
	const mates = w.tableMates(ch.id);
	yield* sleep(w, ch.rng.range(0.2, 1.4));
	while (w.time < end - 2) {
		const partner = w.ch(ch.rng.pick(loves));
		const roll = ch.rng.next();
		if (roll < 0.36) {
			ch.play('drink');
			ch.look({ kind: 'char', id: partner.id }, 1.2);
			yield* sleep(w, 2.7);
		} else if (roll < 0.6) {
			ch.look({ kind: 'char', id: partner.id }, 2);
			ch.play('talk', { dur: 1.8 });
			yield* sleep(w, 2.0);
			partner.later(partner.rng.range(0.2, 0.5), () => partner.play(partner.rng.chance(0.5) ? 'laugh' : 'nod'));
		} else if (roll < 0.8) {
			ch.look({ kind: 'char', id: partner.id }, 1.6);
			ch.play('laugh');
			ch.blushTarget = 0.6;
			ch.later(1.5, () => (ch.blushTarget = 0.2));
			yield* sleep(w, 1.5);
		} else if (roll < 0.9 && mates.length > loves.length) {
			// 같은 사람에게 매칭된 사람끼리 눈치를 본다
			const rival = w.ch(ch.rng.pick(mates.filter((m) => !loves.includes(m))));
			ch.look({ kind: 'char', id: rival.id }, 0.9);
			ch.express('blank', 1.0);
			yield* sleep(w, 1.1);
		} else {
			ch.look({ kind: 'point', x: ch.pos.x, y: 1.3, z: w.stage.window.z }, 1.4);
			yield* sleep(w, 1.5);
		}
		yield* sleep(w, ch.rng.range(0.3, 0.9));
	}
}

function* noodleLoop(w: World, ch: Character, end: number): Co {
	const front = () => ({ kind: 'point' as const, x: ch.pos.x, y: 0.62, z: ch.pos.z + 0.45 });
	yield* sleep(w, ch.rng.range(0.1, 1.0));
	while (w.time < end - 2) {
		const roll = ch.rng.next();
		if (roll < 0.62) {
			ch.look(front(), 2);
			ch.play('eat');
			yield* sleep(w, 2.0);
		} else if (roll < 0.8) {
			ch.play('sigh');
			ch.look({ kind: 'point', x: ch.pos.x, y: 1.6, z: ch.pos.z + 2 }, 1.5);
			yield* sleep(w, 1.8);
		} else {
			const others = w.outcome.solos.filter((o) => o !== ch.id);
			if (others.length) {
				const o = w.ch(ch.rng.pick(others));
				ch.look({ kind: 'char', id: o.id }, 0.9);
				yield* sleep(w, 0.5);
				// 눈이 마주치면 둘 다 얼른 고개를 돌린다
				if (o.gaze?.kind === 'char' && o.gaze.id === ch.id) {
					for (const x of [ch, o]) {
						x.look(front(), 1.0);
						x.showEmote('sweat', 1.2);
						x.express('blank', 1.0);
					}
					w.log('eyesMet', { a: ch.id, b: o.id });
				}
				yield* sleep(w, 0.6);
			} else {
				ch.look({ kind: 'point', x: 0, y: 0.9, z: -3.4 }, 1.2);
				yield* sleep(w, 1.3);
			}
		}
		yield* sleep(w, ch.rng.range(0.2, 0.6));
	}
}
