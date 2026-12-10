import type { Personality } from '../script';
import { findPath, smoothPath, type Seat, type StageLayout, type V2 } from '../stage/layout';
import { angleDiff, clamp, damp, dampAngle, dist, lerp, smoothstep, turnToward, yawOf } from '../motion/math';
import { PathFollower } from '../motion/path';
import { defaultGait, glanceInterval, idleInterval, STRIDE, walkSpeed, type Gait } from '../motion/personality';
import type { Rng } from './rng';
import { GESTURE_EXPRESSION, GESTURE_PROP, GESTURES, type EmoteKind, type Expression, type GestureName, type HeldProp } from './vocab';

/** 걷는 중 몸을 돌리는 최대 속도 (rad/s) */
export const WALK_TURN_RATE = 7;
/** 제자리에서 도는 최대 속도 (rad/s) */
export const TURN_IN_PLACE_RATE = 4.5;
/** 이보다 크게 돌아야 하면 걷기 전에 제자리에서 먼저 돈다 */
export const TURN_IN_PLACE_THRESHOLD = 1.75;
export const ACCEL = 2.2;
export const DECEL = 1.6;
/** 서 있을 때 엉덩이 높이 */
export const HIP_HEIGHT = 0.22;
/** 서 있을 때 머리 중심 높이 */
export const HEAD_HEIGHT = 0.76;
export const NECK_YAW_LIMIT = 1.22;

export type GazeTarget = { kind: 'char'; id: string } | { kind: 'point'; x: number; y: number; z: number } | null;

/** 캐릭터가 사는 세계에서 필요한 것만 */
export interface CharacterWorld {
	time: number;
	stage: StageLayout;
	characters(): Iterable<Character>;
	get(id: string): Character | undefined;
	log(type: string, data: Record<string, unknown>): void;
	glanceTargetFor(ch: Character): GazeTarget;
	/** 걷기를 시작해도 되면 true (출발 시각이 겹치지 않고, 걷는 사람과 엇갈리지 않을 때) */
	claimWalkStart(ch: Character, walk: WalkTo): boolean;
	idleGestureFor(ch: Character): GestureName | null;
}

export interface Action {
	label: string;
	start?(ch: Character, w: CharacterWorld): void;
	/** 끝나면 true */
	update(ch: Character, w: CharacterWorld, dt: number): boolean;
}

export interface GestureState {
	name: GestureName;
	t: number;
	dur: number;
	/** 0.5~1.5 몸짓 크기 */
	scale: number;
}

export class Character {
	readonly id: string;
	readonly name: string;
	readonly lookKey: string;
	readonly personality: Personality;
	readonly rng: Rng;
	readonly npc: boolean;

	// 위치와 몸
	pos: V2 = { x: 0, z: 0 };
	/** 마주 오는 사람을 피해 길에서 비켜선 정도 (월드 좌표) */
	offset: V2 = { x: 0, z: 0 };
	/** 바닥에서 뜬 높이 (스툴에 뛰어오를 때) */
	lift = 0;
	yaw = 0;
	speed = 0;
	/** 지금까지 걸은 거리. 걸음 동작의 위상 = strideDist / STRIDE */
	strideDist = 0;
	walking = false;
	turningInPlace = false;
	gait: Gait;
	node: string | null = null;
	seat: Seat | null = null;
	/** 0 서 있음 ~ 1 앉음 */
	sitBlend = 0;
	squash = 1;
	squashTarget = 1;
	visible = true;

	// 위에 덧씌우는 것들
	gesture: GestureState | null = null;
	/** 바로 전 몸짓 (섞어 넘어가기용) */
	prevGesture: (GestureState & { fadeStart: number }) | null = null;
	expression: Expression = 'neutral';
	baseExpression: Expression = 'neutral';
	expressionUntil = 0;
	blush = 0;
	blushTarget = 0;
	emote: { kind: EmoteKind; t: number; dur: number } | null = null;
	bubble: { text: string; t: number; dur: number } | null = null;
	held: HeldProp = null;
	/** 몸짓과 상관없이 계속 드는 소품 (배달원의 철가방) */
	carry: HeldProp = null;

	// 시선
	gaze: GazeTarget = null;
	gazeUntil = 0;
	headYaw = 0;
	headPitch = 0;
	eyeYaw = 0;
	eyePitch = 0;
	torsoYaw = 0;

	// 행동
	readonly queue: Action[] = [];
	current: Action | null = null;
	private timers: { at: number; fn: () => void }[] = [];
	lastActivity = 0;
	/** 마지막으로 본 세계 시각 */
	now = 0;
	idleEnabled = true;
	private nextIdle = 0;
	private nextGlance = 0;
	/** 디버그 표시용 */
	path: PathFollower | null = null;

	constructor(opts: { id: string; name: string; look: string; personality: Personality; rng: Rng; npc?: boolean }) {
		this.id = opts.id;
		this.name = opts.name;
		this.lookKey = opts.look;
		this.personality = opts.personality;
		this.rng = opts.rng;
		this.npc = opts.npc ?? false;
		this.gait = defaultGait(opts.personality);
		this.nextIdle = idleInterval(this.personality, this.rng);
		this.nextGlance = glanceInterval(this.personality, this.rng);
	}

	// ---------- 위치 ----------

	placeAt(node: string, stage: StageLayout, yaw?: number) {
		this.node = node;
		this.pos = { ...stage.nodes.get(node)!.p };
		if (yaw !== undefined) this.yaw = yaw;
	}

	/** 화면이 가려진 사이에 자리에 앉은 채로 옮겨 둔다 (장면 전환) */
	sitAt(seat: Seat) {
		this.clearQueue();
		this.current = null;
		this.path = null;
		this.walking = false;
		this.turningInPlace = false;
		this.speed = 0;
		this.offset = { x: 0, z: 0 };
		this.lift = 0;
		this.node = null;
		this.seat = seat;
		this.sitBlend = 1;
		this.squash = this.squashTarget = 1;
		this.pos = { ...seat.seat };
		this.yaw = seat.yaw;
		this.torsoYaw = this.headYaw = this.headPitch = this.eyeYaw = this.eyePitch = 0;
		this.gaze = null;
		this.gesture = null;
		this.prevGesture = null;
		this.touch(this.now);
	}

	/** 머리 중심의 월드 좌표 */
	headPos(): { x: number; y: number; z: number } {
		const sitLift = this.seat ? (this.seat.height + 0.03 - HIP_HEIGHT) * this.sitBlend : 0;
		const p = this.worldPos();
		return { x: p.x, y: HEAD_HEIGHT + sitLift + this.lift, z: p.z };
	}

	/** 비켜선 정도까지 더한 실제 위치 */
	worldPos(): V2 {
		if (this.offset.x === 0 && this.offset.z === 0) return this.pos;
		return { x: this.pos.x + this.offset.x, z: this.pos.z + this.offset.z };
	}

	get seated(): boolean {
		return this.seat !== null && this.sitBlend >= 1;
	}

	/** 할 일이 남아 있지 않음 */
	get idle(): boolean {
		return this.current === null && this.queue.length === 0;
	}

	// ---------- 행동 큐 ----------

	enqueue(...actions: Action[]): this {
		this.queue.push(...actions);
		return this;
	}

	clearQueue() {
		this.queue.length = 0;
	}

	walkTo(node: string, opts: WalkOptions = {}): this {
		return this.enqueue(new WalkTo(node, opts));
	}

	/** 자리 앞까지 걸어가서 앉는다 */
	goSit(seatId: string, w: CharacterWorld, opts: WalkOptions = {}): this {
		const seat = w.stage.seats.get(seatId);
		if (!seat) throw new Error(`unknown seat ${seatId}`);
		return this.enqueue(new WalkTo(seat.standNode, opts), new Sit(seat));
	}

	standUp(): this {
		return this.enqueue(new Stand());
	}

	wait(t: number): this {
		return this.enqueue(new Wait(t));
	}

	turnTo(yaw: number): this {
		return this.enqueue(new TurnTo(yaw));
	}

	then(fn: () => void): this {
		return this.enqueue({ label: 'call', update: () => (fn(), true) });
	}

	// ---------- 덧씌우는 것 ----------

	play(name: GestureName, opts: { dur?: number; scale?: number; expression?: Expression; time?: number } = {}): this {
		const now = opts.time ?? this.now;
		if (this.gesture) this.prevGesture = { ...this.gesture, fadeStart: this.gesture.t };
		this.gesture = { name, t: 0, dur: opts.dur ?? GESTURES[name].dur, scale: opts.scale ?? 1 };
		this.held = GESTURE_PROP[name] ?? null;
		const expr = opts.expression ?? GESTURE_EXPRESSION[name];
		if (expr) this.express(expr, this.gesture.dur, now);
		this.touch(now);
		return this;
	}

	express(e: Expression, dur: number | null, now = this.now): this {
		this.expression = e;
		this.expressionUntil = dur === null ? Infinity : now + dur;
		this.touch(now);
		return this;
	}

	/** 계속 유지되는 기본 표정 */
	setMood(e: Expression, now = this.now): this {
		this.baseExpression = e;
		if (this.expressionUntil <= now) this.expression = e;
		return this;
	}

	look(target: GazeTarget, dur: number, now = this.now): this {
		this.gaze = target;
		this.gazeUntil = now + dur;
		this.touch(now);
		return this;
	}

	showEmote(kind: EmoteKind, dur: number): this {
		this.emote = { kind, t: 0, dur };
		return this;
	}

	say(text: string, dur: number): this {
		this.bubble = { text, t: 0, dur };
		return this;
	}

	later(delay: number, fn: () => void, now = this.now): this {
		this.timers.push({ at: now + delay, fn });
		return this;
	}

	touch(now: number) {
		this.lastActivity = Math.max(this.lastActivity, now);
	}

	// ---------- 매 프레임 ----------

	update(w: CharacterWorld, dt: number) {
		const now = w.time;
		this.now = now;
		if (!this.visible) this.touch(now);

		// 예약된 일
		if (this.timers.length) {
			const due = this.timers.filter((t) => t.at <= now);
			if (due.length) {
				this.timers = this.timers.filter((t) => t.at > now);
				for (const t of due) t.fn();
			}
		}

		// 기본 행동
		// 같은 순간에 두 사람이 걷기 시작하지 않도록, 걷기는 순서를 받아 시작한다
		const next = this.queue[0];
		if (!this.current && next && (!(next instanceof WalkTo) || w.claimWalkStart(this, next))) {
			this.current = this.queue.shift()!;
			this.current.start?.(this, w);
			this.touch(now);
		}
		if (this.current) {
			if (this.current.update(this, w, dt)) {
				this.current = null;
				this.touch(now);
			}
		}

		// 걷거나 돌거나 앉고 서는 중에는 움직이고 있는 것이다
		if (this.walking || this.turningInPlace || (this.current !== null && !(this.current instanceof Wait))) this.touch(now);

		// 몸짓
		if (this.gesture) {
			this.gesture.t += dt;
			if (this.gesture.t >= this.gesture.dur) {
				this.prevGesture = { ...this.gesture, fadeStart: this.gesture.t };
				this.gesture = null;
				this.held = null;
				this.touch(now);
			}
		}
		if (this.prevGesture) {
			this.prevGesture.t += dt;
			if (this.prevGesture.t - this.prevGesture.fadeStart > 0.25) this.prevGesture = null;
		}

		// 표정
		if (this.expressionUntil <= now && this.expression !== this.baseExpression) {
			this.expression = this.baseExpression;
			this.touch(now);
		}
		this.blush = damp(this.blush, this.blushTarget, 0.4, dt);
		this.squash = damp(this.squash, this.squashTarget, 0.08, dt);

		if (this.emote) {
			this.emote.t += dt;
			if (this.emote.t >= this.emote.dur) this.emote = null;
		}
		if (this.bubble) {
			this.bubble.t += dt;
			if (this.bubble.t >= this.bubble.dur) this.bubble = null;
		}

		this.updateIdle(w);
		this.updateGaze(w, dt);
	}

	private updateIdle(w: CharacterWorld) {
		const now = w.time;
		if (!this.visible || !this.idleEnabled) return;
		const busyBody = this.walking || this.turningInPlace || (this.current !== null && !(this.current instanceof Wait));
		if (busyBody) return;

		if (!this.gesture && now >= this.nextIdle) {
			const g = w.idleGestureFor(this);
			if (g) this.play(g, { time: now, scale: 0.8 });
			this.nextIdle = now + idleInterval(this.personality, this.rng);
		}
		if (now >= this.gazeUntil && now >= this.nextGlance) {
			const target = w.glanceTargetFor(this);
			const hold = target ? this.rng.range(0.6, 1.6) : this.rng.range(0.8, 1.8);
			this.look(target, hold, now);
			this.nextGlance = now + hold + glanceInterval(this.personality, this.rng) * 0.5;
		}
	}

	private updateGaze(w: CharacterWorld, dt: number) {
		if (w.time >= this.gazeUntil && this.gaze !== null) {
			this.gaze = null;
			this.touch(w.time);
		}
		let relYaw = 0;
		let pitch = 0;
		const target = this.gaze;
		if (target) {
			const from = this.headPos();
			let to: { x: number; y: number; z: number } | null = null;
			if (target.kind === 'char') {
				const other = w.get(target.id);
				if (other && other.visible) to = other.headPos();
			} else {
				to = target;
			}
			if (to) {
				const dx = to.x - from.x;
				const dz = to.z - from.z;
				relYaw = angleDiff(this.yaw, yawOf(dx, dz));
				pitch = clamp(-Math.atan2(to.y - from.y, Math.hypot(dx, dz)), -0.45, 0.5);
			}
		}
		// 눈 → 머리 → 상체 순서로 따라간다
		const eyeTarget = clamp(relYaw, -0.35, 0.35);
		const headTarget = clamp(relYaw * 0.9, -NECK_YAW_LIMIT, NECK_YAW_LIMIT);
		const torsoTarget = this.walking ? 0 : clamp(relYaw - headTarget, -0.45, 0.45);
		const quick = 0.12 + 0.12 * this.personality.shyness;
		this.eyeYaw = damp(this.eyeYaw, eyeTarget - (headTarget - this.headYaw) * 0.5, 0.05, dt);
		this.eyePitch = damp(this.eyePitch, clamp(pitch, -0.2, 0.2), 0.05, dt);
		this.headYaw = dampAngle(this.headYaw, headTarget, quick + 0.08, dt);
		this.headPitch = damp(this.headPitch, pitch * 0.7, quick + 0.1, dt);
		this.torsoYaw = damp(this.torsoYaw, torsoTarget, 0.35, dt);
	}
}

// ---------- 기본 행동들 ----------

export interface WalkOptions {
	gait?: Gait;
	speedMul?: number;
	/** 길의 절반쯤 왔을 때 한 번 */
	onHalf?: (ch: Character) => void;
}

export class WalkTo implements Action {
	label: string;
	follower: PathFollower | null = null;
	s = 0;
	private halfFired = false;
	maxSpeed = 0;

	constructor(
		readonly target: string,
		readonly opts: WalkOptions = {},
	) {
		this.label = `walk → ${target}`;
	}

	/** 출발 전에 길과 속도를 정한다 (여러 번 불러도 같다) */
	plan(ch: Character, w: CharacterWorld): PathFollower {
		if (ch.seat) throw new Error(`${ch.id} must stand up before walking`);
		if (!this.follower) {
			if (!ch.node) throw new Error(`${ch.id} is not on a node`);
			this.follower = new PathFollower(smoothPath(findPath(w.stage, ch.node, this.target)));
			const gait = this.opts.gait ?? defaultGait(ch.personality);
			this.maxSpeed = walkSpeed(ch.personality, gait) * (this.opts.speedMul ?? 1);
		}
		return this.follower;
	}

	start(ch: Character, w: CharacterWorld) {
		const follower = this.plan(ch, w);
		ch.path = follower;
		ch.node = null;
		ch.gait = this.opts.gait ?? defaultGait(ch.personality);
		const dir = follower.directionAt(0);
		ch.turningInPlace = Math.abs(angleDiff(ch.yaw, yawOf(dir.x, dir.z))) > TURN_IN_PLACE_THRESHOLD;
		w.log('walkStart', { id: ch.id, target: this.target });
	}

	update(ch: Character, w: CharacterWorld, dt: number): boolean {
		const f = this.follower!;
		const dir = f.directionAt(this.s);
		const desired = yawOf(dir.x, dir.z);

		if (ch.turningInPlace) {
			ch.yaw = turnToward(ch.yaw, desired, TURN_IN_PLACE_RATE, dt);
			ch.strideDist += TURN_IN_PLACE_RATE * dt * 0.12;
			if (Math.abs(angleDiff(ch.yaw, desired)) < 0.3) ch.turningInPlace = false;
			return false;
		}

		ch.walking = true;
		const remaining = f.length - this.s;
		const err = Math.abs(angleDiff(ch.yaw, desired));
		const heading = clamp(Math.cos(err), 0.35, 1);
		const { slow, offset } = avoidance(ch, w, dir);
		const target = Math.min(this.maxSpeed * heading * slow, Math.sqrt(2 * DECEL * Math.max(remaining, 0)));
		ch.speed = target > ch.speed ? Math.min(target, ch.speed + ACCEL * dt) : Math.max(target, ch.speed - DECEL * 1.6 * dt);
		if (remaining < 0.02 && ch.speed < 0.15) ch.speed = Math.min(ch.speed, 0.15);

		this.s = Math.min(f.length, this.s + ch.speed * dt);
		ch.pos = f.pointAt(this.s);
		ch.yaw = turnToward(ch.yaw, desired, WALK_TURN_RATE, dt);
		ch.strideDist += ch.speed * dt;
		// 마주치면 비켜선다. 도착 직전에는 길 위로 돌아온다
		moveOffset(ch, remaining < 0.6 ? { x: 0, z: 0 } : offset, dt);

		if (!this.halfFired && this.s >= f.length * 0.5) {
			this.halfFired = true;
			this.opts.onHalf?.(ch);
		}

		if (this.s >= f.length - 1e-4) {
			moveOffset(ch, { x: 0, z: 0 }, dt);
			if (ch.offset.x !== 0 || ch.offset.z !== 0) return false;
			ch.speed = 0;
			ch.walking = false;
			ch.node = this.target;
			ch.path = null;
			w.log('walkEnd', { id: ch.id, target: this.target });
			return true;
		}
		return false;
	}
}

/** 비켜서는 속도 (m/s). 걷는 속도와 합쳐도 순간 이동처럼 보이지 않게 작게 */
const SIDESTEP_SPEED = 0.35;

function moveOffset(ch: Character, target: V2, dt: number) {
	const dx = target.x - ch.offset.x;
	const dz = target.z - ch.offset.z;
	const d = Math.hypot(dx, dz);
	const step = SIDESTEP_SPEED * dt;
	ch.offset = d <= step ? { ...target } : { x: ch.offset.x + (dx / d) * step, z: ch.offset.z + (dz / d) * step };
}

/**
 * 다른 사람과 부딪히지 않게 한다.
 * - 같은 방향으로 앞서 걷는 사람이 있으면 속도를 줄여 따라간다.
 * - 마주치거나 엇갈리면 덜 대담한 쪽이 멈춰서 상대의 길에서 비켜선다 (상대를 바라보며).
 *   대담한 쪽은 멈추지 않고 조금 느리게 지나간다. 그래서 서로 막혀 멈추는 일이 없다.
 * - 가만히 서 있는 사람이 앞에 있으면 옆으로 돌아간다.
 */
function avoidance(ch: Character, w: CharacterWorld, dir: V2): { slow: number; offset: V2 } {
	let slow = 1;
	let offset: V2 = { x: 0, z: 0 };
	const me = ch.worldPos();
	for (const o of w.characters()) {
		if (o === ch || !o.visible || o.seat) continue;
		const op = o.worldPos();
		const dx = op.x - me.x;
		const dz = op.z - me.z;
		const d = Math.hypot(dx, dz);
		if (d > 1.3 || d < 1e-6) continue;
		const ahead = (dx * dir.x + dz * dir.z) / d;
		const oDir = { x: Math.sin(o.yaw), z: Math.cos(o.yaw) };
		const sameWay = oDir.x * dir.x + oDir.z * dir.z > 0.5;
		const oMoving = o.walking || o.turningInPlace;

		if (oMoving && sameWay) {
			if (ahead > 0.3 && d < 0.85) slow = Math.min(slow, clamp((d - 0.52) / 0.33, 0, 1));
			continue;
		}
		if (oMoving) {
			// 상대가 나를 향해 오거나 내가 상대 쪽으로 가는 중
			const oAhead = (-dx * oDir.x + -dz * oDir.z) / d;
			if (ahead < 0.1 && oAhead < 0.1) continue;
			const iYield = ch.personality.boldness < o.personality.boldness || (ch.personality.boldness === o.personality.boldness && ch.id > o.id);
			if (iYield) {
				// 상대가 가는 선에서 나를 향하는 방향. 한 줄 위에 있으면 상대의 오른쪽으로
				const along = -dx * oDir.x + -dz * oDir.z;
				let nx = -dx - oDir.x * along;
				let nz = -dz - oDir.z * along;
				const nl = Math.hypot(nx, nz);
				if (nl < 0.05) {
					nx = -oDir.z;
					nz = oDir.x;
				} else {
					nx /= nl;
					nz /= nl;
				}
				// 이미 상대의 길에서 멀어지는 중이면 멈추지 않고 그대로 비켜 간다
				if (nl >= 0.05 && dir.x * nx + dir.z * nz > 0.5) continue;
				offset = { x: nx * 0.55, z: nz * 0.55 };
				slow = Math.min(slow, clamp((d - 0.75) / 0.35, 0, 1));
				if (ch.gaze === null) ch.look({ kind: 'char', id: o.id }, 0.8);
			} else if (d < 0.9) {
				// 양보하는 사람에게서 조금 떨어져 지나간다
				const side = dx * -dir.z + dz * dir.x > 0 ? -1 : 1;
				offset = { x: -dir.z * side * 0.15, z: dir.x * side * 0.15 };
				slow = Math.min(slow, 0.6);
			}
			continue;
		}
		// 서 있는 사람
		if (ahead > 0.2 && d < 0.85) {
			const side = dx * -dir.z + dz * dir.x > 0 ? -1 : 1;
			offset = { x: -dir.z * side * 0.5, z: dir.x * side * 0.5 };
			slow = Math.min(slow, clamp((d - 0.5) / 0.3, 0.2, 1));
		}
	}
	return { slow, offset };
}

export class Wait implements Action {
	label: string;
	private t = 0;
	constructor(readonly dur: number) {
		this.label = `wait ${dur.toFixed(1)}s`;
	}
	update(_ch: Character, _w: CharacterWorld, dt: number): boolean {
		this.t += dt;
		return this.t >= this.dur;
	}
}

export class TurnTo implements Action {
	label = 'turn';
	constructor(readonly yaw: number) {}
	update(ch: Character, _w: CharacterWorld, dt: number): boolean {
		ch.turningInPlace = true;
		ch.yaw = turnToward(ch.yaw, this.yaw, TURN_IN_PLACE_RATE, dt);
		ch.strideDist += TURN_IN_PLACE_RATE * dt * 0.12;
		if (Math.abs(angleDiff(ch.yaw, this.yaw)) < 1e-3) {
			ch.turningInPlace = false;
			return true;
		}
		return false;
	}
}

/** 자리 앞에 서서 → 돌고 → 살짝 웅크렸다가 → 앉으며 뒤로 → 눌렸다 펴짐 */
export class Sit implements Action {
	label: string;
	private phase: 'turn' | 'crouch' | 'down' | 'settle' = 'turn';
	private t = 0;
	private from: V2 = { x: 0, z: 0 };

	constructor(readonly seat: Seat) {
		this.label = `sit ${seat.id}`;
	}

	start(ch: Character) {
		this.from = { ...ch.pos };
	}

	update(ch: Character, w: CharacterWorld, dt: number): boolean {
		const stool = this.seat.kind === 'stool';
		switch (this.phase) {
			case 'turn': {
				ch.turningInPlace = true;
				ch.yaw = turnToward(ch.yaw, this.seat.yaw, TURN_IN_PLACE_RATE, dt);
				ch.strideDist += TURN_IN_PLACE_RATE * dt * 0.12;
				if (Math.abs(angleDiff(ch.yaw, this.seat.yaw)) < 1e-3) {
					ch.turningInPlace = false;
					this.phase = 'crouch';
					this.t = 0;
					ch.seat = this.seat;
					ch.squashTarget = 0.9;
				}
				return false;
			}
			case 'crouch': {
				this.t += dt;
				if (this.t >= 0.14) {
					this.phase = 'down';
					this.t = 0;
					ch.squashTarget = stool ? 1.08 : 1;
				}
				return false;
			}
			case 'down': {
				const dur = stool ? 0.5 : 0.45;
				this.t += dt;
				const u = smoothstep(this.t / dur);
				ch.sitBlend = u;
				ch.pos = { x: lerp(this.from.x, this.seat.seat.x, u), z: lerp(this.from.z, this.seat.seat.z, u) };
				ch.lift = stool ? Math.sin(Math.PI * Math.min(this.t / dur, 1)) * 0.12 : 0;
				if (this.t >= dur) {
					ch.sitBlend = 1;
					ch.lift = 0;
					ch.squash = 0.88;
					ch.squashTarget = 1;
					this.phase = 'settle';
					this.t = 0;
				}
				return false;
			}
			case 'settle': {
				this.t += dt;
				if (this.t >= 0.2) {
					w.log('sat', { id: ch.id, seat: this.seat.id });
					return true;
				}
				return false;
			}
		}
	}
}

/** 몸을 앞으로 기울였다가 → 일어서며 앞으로 → 살짝 늘어났다 돌아옴 */
export class Stand implements Action {
	label = 'stand';
	private phase: 'lean' | 'up' | 'settle' = 'lean';
	private t = 0;
	private seat: Seat | null = null;
	private to: V2 = { x: 0, z: 0 };

	start(ch: Character, w: CharacterWorld) {
		if (!ch.seat) throw new Error(`${ch.id} is not seated`);
		this.seat = ch.seat;
		this.to = { ...w.stage.nodes.get(ch.seat.standNode)!.p };
		ch.squashTarget = 0.93;
	}

	update(ch: Character, w: CharacterWorld, dt: number): boolean {
		const seat = this.seat!;
		const stool = seat.kind === 'stool';
		this.t += dt;
		if (this.phase === 'lean') {
			if (this.t >= 0.16) {
				this.phase = 'up';
				this.t = 0;
				ch.squashTarget = 1.06;
			}
			return false;
		}
		if (this.phase === 'up') {
			const dur = stool ? 0.45 : 0.42;
			const u = smoothstep(this.t / dur);
			ch.sitBlend = 1 - u;
			ch.pos = { x: lerp(seat.seat.x, this.to.x, u), z: lerp(seat.seat.z, this.to.z, u) };
			ch.lift = stool ? Math.sin(Math.PI * Math.min(this.t / dur, 1)) * 0.06 : 0;
			if (this.t >= dur) {
				ch.sitBlend = 0;
				ch.lift = 0;
				ch.squashTarget = 1;
				this.phase = 'settle';
				this.t = 0;
			}
			return false;
		}
		if (this.t >= 0.15) {
			ch.seat = null;
			ch.node = seat.standNode;
			w.log('stood', { id: ch.id, seat: seat.id });
			return true;
		}
		return false;
	}
}

export { STRIDE };
