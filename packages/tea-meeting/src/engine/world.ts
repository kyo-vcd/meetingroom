import { resolveOutcome, scoreOf, type MeetingScript, type Outcome, type Participant, type Personality } from '../script';
import { buildStage, TABLE_HEIGHT, type StageLayout } from '../stage/layout';
import { Character, Wait, WalkTo, type CharacterWorld, type GazeTarget } from './character';
import type { PathFollower } from '../motion/path';
import { Rng } from './rng';
import type { GestureName } from './vocab';

export type Phase = 'entrance' | 'intro' | 'compat' | 'reveal' | 'move' | 'ending' | 'done';
export const PHASES: Phase[] = ['entrance', 'intro', 'compat', 'reveal', 'move', 'ending', 'done'];
export type Shot = 'overview' | 'meeting' | 'tea' | 'counter' | 'cafe';

export interface Arrow {
	from: string;
	to: string;
	t0: number;
	dur: number;
	mutual: boolean;
}

export interface Burst {
	x: number;
	y: number;
	z: number;
	t0: number;
}

export type CoWait = { until: number } | { cond: () => boolean };
export type Co = Generator<CoWait, void, void>;
export interface Task {
	done: boolean;
}

interface RunningTask extends Task {
	gen: Co;
	wait: CoWait | null;
}

export interface WorldEvent {
	t: number;
	type: string;
	[key: string]: unknown;
}

export const DELIVERY_ID = 'delivery';
/** 두 사람이 걷기 시작하는 최소 간격 (초) */
export const MIN_WALK_START_GAP = 0.18;

const DELIVERY_PERSONALITY: Personality = { boldness: 0.8, shyness: 0.1, expressiveness: 0.7, restlessness: 0.3 };

export class World implements CharacterWorld {
	readonly script: MeetingScript;
	readonly outcome: Outcome;
	readonly stage: StageLayout;
	readonly rng: Rng;
	time = 0;
	phase: Phase = 'entrance';
	phaseStart = 0;
	camera: Shot = 'overview';
	/** 카메라가 따로 잡을 사람들 (자기소개하는 사람, 엔딩의 한 탁자나 솔로 둘) */
	focus: string[] | null = null;
	finished = false;

	readonly chars = new Map<string, Character>();
	/** 참가자 id, 참가 순서대로 */
	readonly ids: string[];
	readonly participants = new Map<string, Participant>();
	/** 미팅 테이블 자리 배정 */
	readonly meetingSeat = new Map<string, string>();

	readonly ui = {
		/** pairs: [왼쪽 id, 오른쪽 id], 공개되는 순서 */
		compat: { pairs: [] as [string, string][], revealed: 0, visible: false },
		arrows: [] as Arrow[],
		bursts: [] as Burst[],
		/** 결과 발표 뒤 화면이 어두워졌다 밝아지는 전환 */
		transition: null as { t0: number; out: number; hold: number; in: number } | null,
		/** 찻자리 탁자와 짜장면 가게가 보이는지 (전환 뒤부터) */
		cafe: false,
	};
	readonly props = {
		meetingCups: [] as { x: number; z: number; seat: string }[],
		/** t: 놓인 시각 */
		teaCups: [] as { x: number; z: number; seat: string; color: string; t: number }[],
		bowls: [] as { x: number; z: number; stool: string; t: number }[],
	};
	readonly events: WorldEvent[] = [];
	private tasks: RunningTask[] = [];
	private listeners = new Set<(e: WorldEvent) => void>();

	constructor(script: MeetingScript) {
		this.script = script;
		this.outcome = resolveOutcome(script);
		this.stage = buildStage(this.outcome.groups.map((g) => g.guests.length));
		this.rng = new Rng(script.seed);
		this.ids = script.participants.map((p) => p.id);
		script.participants.forEach((p, i) => {
			this.participants.set(p.id, p);
			const ch = new Character({ id: p.id, name: p.name, look: p.look, personality: p.personality, rng: this.rng.fork(i) });
			this.chars.set(p.id, ch);
		});
		const npc = new Character({ id: DELIVERY_ID, name: '배달원', look: 'delivery', personality: DELIVERY_PERSONALITY, rng: this.rng.fork(99), npc: true });
		this.chars.set(DELIVERY_ID, npc);
		for (const ch of this.chars.values()) {
			ch.placeAt(this.stage.outsideNode, this.stage, Math.PI / 2);
			ch.visible = false;
		}
		const left = this.sideIds('left');
		const right = this.sideIds('right');
		// 오른쪽 사람마다 한 줄씩 공개한다
		this.ui.compat.pairs = right.flatMap((r) => left.map((l) => [l, r] as [string, string]));
		this.rng.shuffle(left).forEach((id, i) => this.meetingSeat.set(id, this.stage.meeting.left[i]!));
		this.rng.shuffle(right).forEach((id, i) => this.meetingSeat.set(id, this.stage.meeting.right[i]!));
		for (const seatId of [...this.stage.meeting.left, ...this.stage.meeting.right]) {
			const s = this.stage.seats.get(seatId)!;
			this.props.meetingCups.push({ x: Math.sign(s.seat.x) * 0.38, z: s.seat.z + 0.08, seat: seatId });
		}
	}

	// ---------- CharacterWorld ----------

	characters(): Iterable<Character> {
		return this.chars.values();
	}

	get(id: string): Character | undefined {
		return this.chars.get(id);
	}

	ch(id: string): Character {
		const c = this.chars.get(id);
		if (!c) throw new Error(`unknown character ${id}`);
		return c;
	}

	log(type: string, data: Record<string, unknown>) {
		const e: WorldEvent = { t: this.time, type, ...data };
		this.events.push(e);
		for (const l of this.listeners) l(e);
	}

	onEvent(fn: (e: WorldEvent) => void): () => void {
		this.listeners.add(fn);
		return () => this.listeners.delete(fn);
	}

	gender(id: string) {
		return this.participants.get(id)?.gender;
	}

	side(id: string) {
		return this.participants.get(id)?.side;
	}

	sideIds(side: 'left' | 'right'): string[] {
		return this.script.participants.filter((p) => p.side === side).map((p) => p.id);
	}

	/** 맞은편 사람들 */
	opposite(id: string): string[] {
		const s = this.side(id);
		return this.ids.filter((o) => this.side(o) !== s);
	}

	score(a: string, b: string): number {
		return scoreOf(this.script, a, b);
	}

	/** 같은 탁자에 앉는 사람들 (자기 빼고). 매칭되지 않았으면 빈 목록 */
	tableMates(id: string): string[] {
		const g = this.outcome.groups.find((x) => x.host === id || x.guests.includes(id));
		return g ? [g.host, ...g.guests].filter((o) => o !== id) : [];
	}

	/** 마음이 가는 사람: 왼쪽 사람은 매칭된 사람들, 오른쪽 사람은 자기를 맞아 준 왼쪽 사람 */
	matchesOf(id: string): string[] {
		const g = this.outcome.groups.find((x) => x.host === id);
		if (g) return g.guests;
		const host = this.outcome.matchOf[id];
		return host ? [host] : [];
	}

	private lastWalkStart = -Infinity;

	claimWalkStart(ch: Character, walk: WalkTo): boolean {
		if (!ch.npc && this.time - this.lastWalkStart < MIN_WALK_START_GAP) return false;
		const mine = walk.plan(ch, this);
		for (const o of this.chars.values()) {
			if (o === ch || !o.visible || !(o.current instanceof WalkTo) || !o.current.follower) continue;
			if (pathsCross(mine, walk.maxSpeed, 0, o.current.follower, o.current.maxSpeed, o.current.s)) return false;
		}
		if (!ch.npc) this.lastWalkStart = this.time;
		return true;
	}

	/** 쉴 때 슬쩍 볼 곳 */
	glanceTargetFor(ch: Character): GazeTarget {
		const r = ch.rng;
		const p = ch.personality;
		const seat = ch.seat;
		const front = (d: number, y: number): GazeTarget => ({ kind: 'point', x: ch.pos.x + Math.sin(ch.yaw) * d, y, z: ch.pos.z + Math.cos(ch.yaw) * d });
		if (ch.npc || !seat) return r.chance(0.6) ? null : front(1.5, 0.6);
		if (seat.kind === 'stool') {
			const others = this.outcome.solos.filter((o) => o !== ch.id && this.ch(o).seated);
			const roll = r.next();
			if (roll < 0.45) return front(0.45, 0.62);
			if (roll < 0.62 && others.length) return { kind: 'char', id: r.pick(others) };
			if (roll < 0.78) {
				const t = this.stage.teaTables[0];
				if (!t) return null;
				return { kind: 'point', x: t.center.x, y: 0.9, z: t.center.z };
			}
			return null;
		}
		const loves = this.matchesOf(ch.id);
		if (loves.length && seat.id.startsWith('tea:')) {
			const roll = r.next();
			const mates = this.tableMates(ch.id);
			if (roll < 0.6) return { kind: 'char', id: r.pick(loves) };
			// 같은 사람에게 매칭된 다른 사람을 슬쩍 본다
			if (roll < 0.7) return { kind: 'char', id: r.pick(mates) };
			if (roll < 0.9) return front(0.4, TABLE_HEIGHT);
			return { kind: 'point', x: ch.pos.x, y: 1.3, z: this.stage.window.z };
		}
		// 미팅 테이블
		const roll = r.next();
		if (p.restlessness >= 0.6 && roll < 0.35) return { kind: 'point', x: ch.pos.x * 0.5, y: 1.4, z: this.stage.window.z };
		if (p.shyness >= 0.5 && roll < 0.5) return front(0.45, TABLE_HEIGHT);
		const seated = this.ids.filter((o) => o !== ch.id && this.ch(o).seated && this.ch(o).seat?.id.startsWith('meet:'));
		if (seated.length && roll < 0.85) {
			const opp = seated.filter((o) => this.side(o) !== this.side(ch.id));
			return { kind: 'char', id: r.pick(opp.length && r.chance(0.6) ? opp : seated) };
		}
		return null;
	}

	/** 쉴 때 하는 작은 몸짓 */
	idleGestureFor(ch: Character): GestureName | null {
		const r = ch.rng;
		const p = ch.personality;
		if (ch.npc) return null;
		if (!ch.seat) return r.pick<GestureName>(p.restlessness > 0.5 ? ['footTap', 'lookAround', 'sway'] : ['sway', 'footTap']);
		if (ch.seat.kind === 'stool') return r.pick<GestureName>(['sigh', 'eat', 'eat']);
		const options: GestureName[] = ['sway', 'sip'];
		if (p.shyness >= 0.5) options.push('fidget', 'fidget', 'tapFinger');
		if (p.restlessness >= 0.5) options.push('lookAround', 'tapFinger');
		if (p.expressiveness >= 0.6 && this.gender(ch.id) === 'female') options.push('hairFlip');
		if (p.boldness >= 0.6) options.push('nod');
		options.push('chin');
		return r.pick(options);
	}

	// ---------- 진행 ----------

	setPhase(phase: Phase) {
		this.phase = phase;
		this.phaseStart = this.time;
		this.log('phase', { phase });
	}

	spawn(gen: Co): Task {
		const t: RunningTask = { gen, wait: null, done: false };
		this.tasks.push(t);
		this.advance(t);
		return t;
	}

	private ready(w: CoWait): boolean {
		return 'until' in w ? this.time >= w.until - 1e-9 : w.cond();
	}

	private advance(t: RunningTask) {
		while (!t.done) {
			if (t.wait && !this.ready(t.wait)) return;
			const r = t.gen.next();
			if (r.done) {
				t.done = true;
				return;
			}
			t.wait = r.value;
		}
	}

	/** 한 걸음 (고정 dt 권장) */
	step(dt: number) {
		this.time += dt;
		for (const ch of this.chars.values()) ch.update(this, dt);
		for (const ch of this.chars.values()) ch.now = this.time;
		for (let i = 0; i < 4; i++) {
			for (const t of [...this.tasks]) this.advance(t);
		}
		this.tasks = this.tasks.filter((t) => !t.done);
		this.ui.arrows = this.ui.arrows.filter((a) => this.phase === 'reveal' || this.time - a.t0 < a.dur + 1.5);
		this.ui.bursts = this.ui.bursts.filter((b) => this.time - b.t0 < 2);
	}

	isBusyBody(ch: Character): boolean {
		return ch.walking || ch.turningInPlace || (ch.current !== null && !(ch.current instanceof Wait));
	}
}

// ---------- 길 엇갈림 예측 ----------

/** 두 사람이 이 간격보다 가까워지면 엇갈린다고 본다 (머리가 커서 넉넉히) */
export const PASSING_GAP = 0.55;

/**
 * 지금 걷기 시작하면 이미 걷고 있는 사람과 부딪히는지 미리 본다.
 * 같은 방향으로 따라가는 것은 괜찮다 (걷는 중에 속도를 줄여 따라간다).
 */
export function pathsCross(a: PathFollower, va: number, sa: number, b: PathFollower, vb: number, sb: number): boolean {
	const horizon = Math.max((a.length - sa) / Math.max(va, 0.1), (b.length - sb) / Math.max(vb, 0.1)) + 1.5;
	for (let t = 0; t <= horizon; t += 0.1) {
		// 출발할 때 가속하는 시간을 대략 빼 준다
		const ta = sa + va * Math.max(0, t - 0.25);
		const pa = a.pointAt(ta);
		const da = a.directionAt(ta);
		// 서로 양보하며 느려지는 만큼 시각이 어긋날 수 있어 앞뒤 1초를 함께 본다
		for (let k = -1; k <= 1; k += 0.25) {
			const tb = sb + vb * Math.max(0, t + k);
			const pb = b.pointAt(tb);
			if (Math.hypot(pa.x - pb.x, pa.z - pb.z) >= PASSING_GAP) continue;
			const db = b.directionAt(tb);
			const bDone = tb >= b.length;
			if (!bDone && da.x * db.x + da.z * db.z > 0.5) continue;
			return true;
		}
	}
	return false;
}

// ---------- 코루틴 도우미 ----------

export function* sleep(w: World, t: number): Co {
	yield { until: w.time + t };
}

export function* until(fn: () => boolean): Co {
	yield { cond: fn };
}

export function* join(tasks: Task[]): Co {
	yield { cond: () => tasks.every((t) => t.done) };
}
