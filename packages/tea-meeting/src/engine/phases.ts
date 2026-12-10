import { TABLE_HEIGHT } from '../stage/layout';
import { avoidGazeChance, gazeHold, reactionDelay, reactionScale, walkSpeed } from '../motion/personality';
import type { Character } from './character';
import { DELIVERY_ID, join, sleep, until, type Co, type Task, type World } from './world';

/** 일곱 단계를 차례로 진행한다 */
export function* runMeeting(w: World): Co {
	yield* entrance(w);
	yield* intro(w);
	yield* compat(w);
	yield* choose(w);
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
	const men = w.ids.filter((id) => w.gender(id) === 'male');
	const women = w.ids.filter((id) => w.gender(id) === 'female');
	const bySeat = (ids: string[]) => [...ids].sort((a, b) => w.meetingSeat.get(a)!.localeCompare(w.meetingSeat.get(b)!));
	const m = bySeat(men);
	const f = bySeat(women);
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
			// 같은 성별의 다른 사람은 그쪽을 본다
			for (const o of w.ids.map((id) => w.ch(id))) {
				if (o === a || o === b || !o.rng.chance(0.45)) continue;
				const target = w.gender(o.id) === 'male' ? b : a;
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
	}
	yield* sleep(w, 1.4);
}

// ---------- 4. 마음 선택 ----------

function* choose(w: World): Co {
	w.setPhase('choose');
	w.ui.compat.visible = false;
	w.ui.decided.clear();
	const tasks = w.ids.map((id) => w.spawn(decide(w, w.ch(id))));
	yield* join(tasks);
	yield* sleep(w, 0.8);
}

function* decide(w: World, ch: Character): Co {
	yield* sleep(w, ch.rng.range(0, 0.6));
	ch.play('chin', { dur: 2.6 });
	for (const c of ch.rng.shuffle(w.opposite(ch.id))) {
		const hold = 0.45 + 0.5 * ch.personality.boldness + ch.rng.range(0, 0.3);
		ch.look({ kind: 'char', id: c }, hold);
		yield* sleep(w, hold + 0.15);
	}
	ch.look({ kind: 'point', x: ch.pos.x * 0.6, y: TABLE_HEIGHT, z: ch.pos.z }, 0.8);
	yield* sleep(w, 0.5 + ch.rng.range(0, 0.8));
	ch.play('nod', { scale: 1.1 });
	w.ui.decided.add(ch.id);
	w.log('decided', { id: ch.id });
	yield* sleep(w, 0.6);
	ch.play('tapFinger', { dur: 1.4 });
}

// ---------- 5. 결과 공개 ----------

function* reveal(w: World): Co {
	w.setPhase('reveal');
	w.ui.arrows = [];
	const women = w.ids.filter((id) => w.gender(id) === 'female');
	const men = w.ids.filter((id) => w.gender(id) === 'male');
	const got: Record<string, string[]> = Object.fromEntries(w.ids.map((id) => [id, [] as string[]]));
	for (const from of [...women, ...men]) {
		const to = w.script.picks[from];
		if (!to) continue;
		const c = w.ch(from);
		const t = w.ch(to);
		yield* sleep(w, 0.45);
		c.look({ kind: 'char', id: to }, 2.2);
		c.play('throwHeart', { scale: reactionScale(c.personality) });
		yield* sleep(w, 0.25);
		const arrow = { from, to, t0: w.time, dur: 0.9, mutual: false };
		w.ui.arrows.push(arrow);
		w.log('arrow', { from, to });
		yield* sleep(w, 0.9);
		got[to]!.push(from);

		// 받은 사람의 반응
		t.later(reactionDelay(t.personality, t.rng) * 0.6, () => {
			t.look({ kind: 'char', id: from }, 1.4);
			if (t.personality.shyness >= 0.5) {
				t.play('coverMouth');
				t.blushTarget = 0.9;
				t.later(2.5, () => (t.blushTarget = 0.2));
			} else {
				t.play('surprise', { scale: reactionScale(t.personality) });
			}
			t.showEmote('exclaim', 1.0);
		});

		if (got[to]!.length >= 2) {
			t.later(0.6, () => t.showEmote('sparkle', 2.4));
			const rivals = got[to]!.map((id) => w.ch(id));
			for (const r of rivals) {
				const other = rivals.find((x) => x !== r);
				if (other) r.later(r.rng.range(0.5, 1.0), () => r.look({ kind: 'char', id: other.id }, 0.9));
			}
		}

		// 서로 골랐다
		if (w.script.picks[to] === from && got[from]!.includes(to)) {
			arrow.mutual = true;
			const back = w.ui.arrows.find((a) => a.from === to && a.to === from);
			if (back) back.mutual = true;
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
			w.log('couple', { a: from, b: to });
			yield* sleep(w, 1.0);
		}
		yield* sleep(w, 0.5);
	}

	// 고른 사람이 다른 사람을 골랐을 때, 아무도 고르지 않았을 때
	yield* sleep(w, 0.6);
	for (const id of w.ids) {
		const ch = w.ch(id);
		if (w.partnerOf(id)) continue;
		const target = w.script.picks[id];
		if (got[id]!.length === 0) {
			ch.later(ch.rng.range(0.1, 0.7), () => {
				ch.play('sigh');
				ch.showEmote('cloud', 3.5);
				ch.setMood('sad');
			});
		} else if (target) {
			ch.later(ch.rng.range(0.1, 0.7), () => {
				ch.look({ kind: 'char', id: target }, 1.0);
				ch.play('awkwardLaugh');
				ch.showEmote('sweat', 2);
				ch.setMood('blank');
			});
		}
	}
	yield* sleep(w, 3.0);
}

// ---------- 6. 이동 ----------

function* move(w: World): Co {
	w.setPhase('move');
	w.camera = 'overview';
	w.ui.arrows = [];
	const tasks: Task[] = [];
	const tableOrder = [0, 2, 1];
	w.outcome.couples.forEach(([m, f], i) => {
		const table = w.stage.coupleTables[tableOrder[i]!]!;
		const color = TEA_COLORS[i % TEA_COLORS.length]!;
		for (const [k, seatId] of table.seats.entries()) {
			const s = w.stage.seats.get(seatId)!;
			w.props.teaCups.push({ x: table.center.x + (k === 0 ? -0.2 : 0.2), z: s.seat.z + 0.06, seat: seatId, color, t: w.time });
		}
		tasks.push(w.spawn(coupleGo(w, w.ch(m), w.ch(f), table.seats)));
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

function* coupleGo(w: World, m: Character, f: Character, seats: [string, string]): Co {
	yield* sleep(w, m.rng.range(0.2, 0.8));
	const [bold, other] = m.personality.boldness >= f.personality.boldness ? [m, f] : [f, m];
	bold.look({ kind: 'char', id: other.id }, 1.2);
	bold.play('offerHand');
	yield* sleep(w, 0.6);
	other.look({ kind: 'char', id: bold.id }, 0.8);
	other.express('shy', 1.2);
	bold.standUp();
	yield* sleep(w, bold.rng.range(0.2, 0.4));
	other.standUp();
	// 두 사람이 같은 속도로 걷는다
	const common = Math.min(walkSpeed(m.personality, 'normal'), walkSpeed(f.personality, 'normal'));
	for (const [ch, seat] of [
		[m, seats[0]],
		[f, seats[1]],
	] as const) {
		ch.setMood('happy');
		ch.goSit(seat, w, { gait: 'normal', speedMul: common / walkSpeed(ch.personality, 'normal') });
		ch.then(() => {
			ch.look({ kind: 'char', id: ch === m ? f.id : m.id }, 1.5);
			ch.setMood('smile');
		});
	}
	yield* until(() => m.idle && f.idle);
}

function* soloGo(w: World, ch: Character, stool: string, delay: number): Co {
	yield* sleep(w, delay + ch.rng.range(0, 0.3));
	ch.standUp();
	yield* until(() => ch.idle);
	ch.play('sigh');
	yield* sleep(w, 0.5);
	const table = w.stage.coupleTables[0]!;
	ch.goSit(stool, w, {
		gait: 'sad',
		onHalf: (c) => c.look({ kind: 'point', x: table.center.x, y: 0.9, z: table.center.z }, 1.2),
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
	for (const [m, f] of w.outcome.couples) {
		tasks.push(w.spawn(teaLoop(w, w.ch(m), w.ch(f), end)));
		tasks.push(w.spawn(teaLoop(w, w.ch(f), w.ch(m), end)));
	}
	for (const id of w.outcome.solos) tasks.push(w.spawn(noodleLoop(w, w.ch(id), end)));
	tasks.push(w.spawn(endingCamera(w, end)));
	yield* join(tasks);
}

/** 세로 화면이라 한 번에 한 커플, 솔로는 둘씩 잡고 돌아가며 보여 준 뒤 전체로 빠진다 */
function* endingCamera(w: World, end: number): Co {
	const subjects: { shot: 'tea' | 'counter'; ids: string[] }[] = w.outcome.couples.map((c) => ({ shot: 'tea' as const, ids: [...c] }));
	const solos = [...w.outcome.solos].sort((a, b) => w.ch(a).pos.x - w.ch(b).pos.x);
	const groups: string[][] = [];
	for (let i = 0; i < solos.length; i += 2) groups.push(solos.slice(i, i + 2));
	// 커플과 솔로를 번갈아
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

function* teaLoop(w: World, ch: Character, partner: Character, end: number): Co {
	yield* sleep(w, ch.rng.range(0.2, 1.4));
	while (w.time < end - 2) {
		const roll = ch.rng.next();
		if (roll < 0.4) {
			ch.play('drink');
			ch.look({ kind: 'char', id: partner.id }, 1.2);
			yield* sleep(w, 2.7);
		} else if (roll < 0.65) {
			ch.look({ kind: 'char', id: partner.id }, 2);
			ch.play('talk', { dur: 1.8 });
			yield* sleep(w, 2.0);
			partner.later(partner.rng.range(0.2, 0.5), () => partner.play(partner.rng.chance(0.5) ? 'laugh' : 'nod'));
		} else if (roll < 0.85) {
			ch.look({ kind: 'char', id: partner.id }, 1.6);
			ch.play('laugh');
			ch.blushTarget = 0.6;
			ch.later(1.5, () => (ch.blushTarget = 0.2));
			yield* sleep(w, 1.5);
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
