/**
 * 엔진 상태 → 관절 각도. three를 모르는 순수 함수라 테스트할 수 있다.
 *
 * 축 약속 (캐릭터 기준, +z가 앞):
 * - 팔/다리 rotation.x 가 음수면 앞으로 든다
 * - 팔 out 은 몸 바깥으로 벌리는 정도 (양쪽 모두 +가 바깥)
 * - 팔 0은 x− 쪽, 팔 1은 x+ 쪽. 몸짓은 주로 팔 1로 한다
 */
import type { Character, GestureState } from '../engine/character';
import { HIP_HEIGHT } from '../engine/character';
import type { GestureName } from '../engine/vocab';
import { clamp, lerp, smoothstep } from '../motion/math';
import { STRIDE, type Gait } from '../motion/personality';

export interface Arm {
	x: number;
	out: number;
}

export interface Pose {
	/** 몸 전체를 올리는 높이 (앉은 높이, 뛰어오름) */
	rootY: number;
	/** 걸음과 몸짓으로 들썩이는 높이 */
	bob: number;
	lean: number;
	roll: number;
	torsoYaw: number;
	headYaw: number;
	headPitch: number;
	headRoll: number;
	arm0: Arm;
	arm1: Arm;
	leg0: number;
	leg1: number;
	/** 세로로 눌린 정도 (1 보통) */
	squash: number;
}

/** 몸짓이 덧붙이는 것. 팔은 덮어쓰고 나머지는 더한다 */
interface GesturePose {
	arm0?: Arm;
	arm1?: Arm;
	lean?: number;
	roll?: number;
	bob?: number;
	headYaw?: number;
	headPitch?: number;
	headRoll?: number;
	leg1?: number;
}

const TAU = Math.PI * 2;
const pulse = (u: number, a: number, b: number) => smoothstep(clamp((u - a) / Math.max(b - a, 1e-6), 0, 1));
/** a~b 구간에서 올라갔다가 c~d 구간에서 내려온다 */
const hold = (u: number, a: number, b: number, c: number, d: number) => pulse(u, a, b) * (1 - pulse(u, c, d));

/** 몸짓마다 모양. u는 0~1 진행, t는 초, s는 크기 */
const GESTURE_POSES: Record<GestureName, (u: number, t: number, s: number) => GesturePose> = {
	talk: (u, t, s) => ({
		arm1: { x: -0.75 - 0.25 * s * Math.sin(t * 5.2), out: 0.35 + 0.15 * Math.sin(t * 3.1) },
		arm0: { x: -0.55 - 0.1 * s * Math.sin(t * 4.1 + 1), out: 0.2 },
		headPitch: 0.06 * s * Math.sin(t * 6.3),
		headRoll: 0.05 * s * Math.sin(t * 2.7),
		lean: 0.05 * s,
	}),
	nod: (u, _t, s) => ({ headPitch: 0.3 * s * Math.max(0, Math.sin(u * TAU * 2)), lean: 0.04 * s }),
	laugh: (u, t, s) => ({
		arm0: { x: -0.55, out: -0.05 },
		arm1: { x: -0.55, out: -0.05 },
		headPitch: -0.18 * s * hold(u, 0, 0.15, 0.75, 1),
		bob: 0.025 * s * Math.abs(Math.sin(t * 13)),
		roll: 0.04 * s * Math.sin(t * 6),
	}),
	surprise: (u, _t, s) => ({
		arm0: { x: -0.35, out: 0.9 * s },
		arm1: { x: -0.35, out: 0.9 * s },
		lean: -0.12 * s,
		headPitch: -0.12 * s,
		bob: 0.09 * s * Math.sin(Math.PI * clamp(u / 0.3, 0, 1)),
	}),
	coverMouth: (u, t, s) => ({
		arm1: { x: -2.55, out: -0.38 },
		arm0: { x: -0.7, out: -0.05 },
		headPitch: 0.12,
		headRoll: 0.08 * Math.sin(t * 2),
		lean: -0.05 * s,
	}),
	clap: (_u, t, s) => {
		const c = Math.abs(Math.sin(t * 11));
		return {
			arm0: { x: -1.15, out: 0.25 * c - 0.18 },
			arm1: { x: -1.15, out: 0.25 * c - 0.18 },
			bob: 0.02 * s * c,
			headPitch: -0.05,
		};
	},
	sigh: (u, _t, s) => {
		const k = Math.sin(Math.PI * u);
		return { lean: 0.16 * s * k, headPitch: 0.3 * s * k, bob: -0.025 * k, arm0: { x: 0.05, out: 0.05 }, arm1: { x: 0.05, out: 0.05 } };
	},
	shrug: (u, _t, s) => {
		const k = hold(u, 0, 0.25, 0.7, 1);
		return { arm0: { x: -0.45, out: 0.65 * s }, arm1: { x: -0.45, out: 0.65 * s }, headRoll: 0.16 * k * s, bob: 0.03 * k };
	},
	chin: (u, t, _s) => ({
		arm1: { x: -2.35, out: -0.25 },
		arm0: { x: -0.95, out: 0.05 },
		headRoll: 0.16,
		headPitch: 0.06,
		lean: 0.12,
		roll: 0.04,
	}),
	tapFinger: (u, t) => ({
		arm1: { x: -1.0 - 0.06 * Math.max(0, Math.sin(t * 16)), out: -0.08 },
		headPitch: 0.06,
	}),
	hairFlip: (u, _t, s) => {
		const k = hold(u, 0, 0.3, 0.55, 0.9);
		return { arm1: { x: -2.4 - 0.4 * k, out: 0.55 }, headRoll: -0.25 * s * k, headYaw: 0.2 * k };
	},
	wave: (_u, t, s) => ({
		arm1: { x: -0.4, out: 2.5 + 0.3 * Math.sin(t * 12) },
		headRoll: 0.08 * s,
		bob: 0.015 * Math.abs(Math.sin(t * 6)),
	}),
	drink: (u) => {
		const k = hold(u, 0.05, 0.3, 0.72, 0.95);
		return { arm1: { x: lerp(-1.0, -2.25, k), out: lerp(0.05, -0.3, k) }, headPitch: -0.25 * hold(u, 0.25, 0.4, 0.65, 0.78) };
	},
	sip: (u) => {
		const k = hold(u, 0.05, 0.35, 0.65, 0.95);
		return { arm1: { x: lerp(-1.0, -2.2, k), out: lerp(0.05, -0.28, k) }, headPitch: -0.1 * k };
	},
	eat: (u, t) => {
		const bite = Math.max(0, Math.sin(u * TAU * 2 - Math.PI / 2) * 0.5 + 0.5);
		return {
			arm1: { x: -1.05 - 0.8 * bite, out: -0.12 * bite },
			arm0: { x: -0.95, out: 0.05 },
			headPitch: 0.1 - 0.12 * bite,
			lean: 0.1 - 0.04 * bite,
			bob: 0.008 * Math.sin(t * 9),
		};
	},
	lookAround: (u) => ({ headYaw: 0.75 * Math.sin(u * TAU), headPitch: -0.05 }),
	fidget: (_u, t) => ({
		arm0: { x: -0.6, out: -0.32 + 0.05 * Math.sin(t * 7) },
		arm1: { x: -0.6, out: -0.32 + 0.05 * Math.sin(t * 7 + 2) },
		headPitch: 0.15,
		roll: 0.03 * Math.sin(t * 3),
	}),
	footTap: (_u, t) => ({ leg1: -0.22 * Math.max(0, Math.sin(t * 14)) }),
	sway: (u, _t, s) => ({ roll: 0.07 * s * Math.sin(u * TAU * 1.5), headRoll: 0.09 * s * Math.sin(u * TAU * 1.5 + 0.6) }),
	yawn: (u) => {
		const k = hold(u, 0, 0.3, 0.7, 1);
		return { arm0: { x: -2.7, out: 0.35 }, arm1: { x: -2.7, out: 0.35 }, lean: -0.1 * k, headPitch: -0.25 * k };
	},
	putDown: (u) => {
		const k = Math.sin(Math.PI * u);
		return { arm0: { x: -1.2 * k - 0.1, out: 0.1 }, lean: 0.25 * k, headPitch: 0.2 * k };
	},
	bow: (u, _t, s) => {
		const k = Math.sin(Math.PI * u);
		return { lean: 0.5 * s * k, headPitch: 0.25 * k, arm0: { x: 0.05, out: 0 }, arm1: { x: 0.05, out: 0 } };
	},
	scratchHead: (_u, t) => ({ arm1: { x: -2.55, out: 0.85 + 0.08 * Math.sin(t * 14) }, headRoll: 0.16, headPitch: 0.06 }),
	throwHeart: (u, _t, s) => {
		const k = pulse(u, 0.1, 0.45);
		return { arm1: { x: lerp(-1.9, -1.35, k), out: lerp(-0.35, 0.25, k) }, lean: 0.06 * s * k, bob: 0.02 * Math.sin(Math.PI * u) };
	},
	awkwardLaugh: (_u, t) => ({ arm1: { x: -2.6, out: 0.7 + 0.05 * Math.sin(t * 9) }, headRoll: -0.12, headPitch: 0.04 }),
	offerHand: (u, _t, s) => {
		const k = hold(u, 0, 0.3, 0.75, 1);
		return { arm1: { x: -1.3 * k, out: 0.15 }, lean: 0.12 * s * k, headPitch: 0.08 * k };
	},
	hesitate: (u) => {
		const k = Math.sin(Math.PI * u);
		return { arm0: { x: -0.55, out: -0.3 }, arm1: { x: -0.55, out: -0.3 }, lean: -0.12 * k, headPitch: 0.15 * k, bob: -0.01 * k };
	},
};

const GAIT: Record<Gait, { lean: number; arm: number; leg: number; bounce: number; head: number; waddle: number; armX: number; armOut: number }> = {
	normal: { lean: 0.05, arm: 0.5, leg: 0.5, bounce: 0.03, head: 0, waddle: 0.04, armX: 0, armOut: 0.18 },
	proud: { lean: -0.04, arm: 0.75, leg: 0.6, bounce: 0.045, head: -0.12, waddle: 0.06, armX: 0, armOut: 0.24 },
	shy: { lean: 0.08, arm: 0.18, leg: 0.4, bounce: 0.02, head: 0.18, waddle: 0.03, armX: -0.4, armOut: -0.15 },
	sad: { lean: 0.17, arm: 0.12, leg: 0.34, bounce: 0.012, head: 0.33, waddle: 0.02, armX: 0.05, armOut: 0.06 },
};

function envelope(g: GestureState): number {
	const edge = Math.min(0.22, g.dur * 0.25);
	return smoothstep(clamp(g.t / edge, 0, 1)) * smoothstep(clamp((g.dur - g.t) / edge, 0, 1));
}

function gestureAt(g: GestureState, t: number): GesturePose {
	return GESTURE_POSES[g.name](clamp(t / g.dur, 0, 1), t, g.scale);
}

const blendArm = (a: Arm, b: Arm | undefined, k: number): Arm => (b && k > 0 ? { x: lerp(a.x, b.x, k), out: lerp(a.out, b.out, k) } : a);

/** 캐릭터 하나의 지금 자세 */
export function computePose(ch: Character, time: number): Pose {
	const seat = ch.seat;
	const sit = ch.sitBlend;
	const sitLift = seat ? (seat.height + 0.03 - HIP_HEIGHT) * sit : 0;
	const g = GAIT[ch.gait];

	const pose: Pose = {
		rootY: sitLift + ch.lift,
		bob: 0,
		lean: 0,
		roll: 0,
		torsoYaw: ch.torsoYaw,
		headYaw: ch.headYaw,
		headPitch: ch.headPitch,
		headRoll: 0,
		arm0: { x: 0, out: 0.16 },
		arm1: { x: 0, out: 0.16 },
		leg0: 0,
		leg1: 0,
		squash: ch.squash,
	};

	// 숨쉬기
	const breath = Math.sin(time * 2.3 + ch.id.length * 1.7);
	pose.bob += 0.004 * breath;
	pose.arm0.out += 0.015 * breath;
	pose.arm1.out += 0.015 * breath;

	// 걷기 (제자리 돌기도 발을 조금 옮긴다)
	const walkW = ch.walking ? clamp(ch.speed / 0.35, 0, 1) : 0;
	const turnW = ch.turningInPlace ? 0.45 : 0;
	const stepW = Math.max(walkW, turnW);
	if (stepW > 0) {
		const phase = (ch.strideDist / STRIDE) * Math.PI;
		const sw = Math.sin(phase);
		pose.leg0 = sw * g.leg * stepW;
		pose.leg1 = -sw * g.leg * stepW;
		pose.arm0 = { x: g.armX * walkW - sw * g.arm * stepW, out: lerp(0.16, g.armOut, walkW) };
		pose.arm1 = { x: g.armX * walkW + sw * g.arm * stepW, out: lerp(0.16, g.armOut, walkW) };
		pose.bob += g.bounce * stepW * Math.abs(Math.cos(phase));
		pose.roll += g.waddle * stepW * sw;
		pose.lean += (g.lean + 0.06 * clamp(ch.speed, 0, 1)) * walkW;
		pose.headPitch += g.head * walkW;
	} else if (!seat) {
		// 서서 기다릴 때는 기분에 따라 고개
		if (ch.gait === 'sad') pose.headPitch += 0.15;
	}

	// 앉기: 다리는 앞으로, 팔은 탁자 위로
	if (seat && sit > 0) {
		const stool = seat.kind === 'stool';
		const legSit = stool ? -1.05 : -1.35;
		pose.leg0 = lerp(pose.leg0, legSit, sit);
		pose.leg1 = lerp(pose.leg1, legSit, sit);
		if (stool && sit >= 1) {
			// 스툴에서는 발을 달랑거린다
			const k = 0.08 + 0.12 * ch.personality.restlessness;
			pose.leg0 += k * Math.sin(time * 2.6 + 1);
			pose.leg1 += k * Math.sin(time * 2.6 + 2.2);
		}
		pose.arm0 = blendArm(pose.arm0, { x: -0.95, out: 0.06 }, sit);
		pose.arm1 = blendArm(pose.arm1, { x: -0.95, out: 0.06 }, sit);
		// 앉고 서는 중에는 몸을 앞으로 숙인다
		pose.lean += 0.32 * Math.sin(Math.PI * sit);
	}
	if (seat && sit >= 1 && ch.expression === 'sad') {
		// 어깨는 처지지만 얼굴은 보이게
		pose.lean += 0.08;
		pose.headPitch += 0.06;
		pose.arm0.out -= 0.04;
		pose.arm1.out -= 0.04;
	}

	// 철가방
	if (ch.carry === 'box') {
		pose.arm1 = { x: 0.03 + 0.04 * Math.sin((ch.strideDist / STRIDE) * Math.PI), out: 0.3 };
	}

	// 몸짓 (직전 몸짓은 0.25초 동안 빠지며 섞인다)
	const layers: [GesturePose, number][] = [];
	if (ch.prevGesture) {
		const p = ch.prevGesture;
		const fade = 1 - clamp((p.t - p.fadeStart) / 0.25, 0, 1);
		const at: GestureState = { ...p, t: p.fadeStart };
		const k = envelope(at) * fade;
		if (k > 0) layers.push([gestureAt(at, p.fadeStart), k]);
	}
	if (ch.gesture) layers.push([gestureAt(ch.gesture, ch.gesture.t), envelope(ch.gesture)]);
	for (const [gp, k] of layers) {
		pose.arm0 = blendArm(pose.arm0, gp.arm0, k);
		pose.arm1 = blendArm(pose.arm1, gp.arm1, k);
		pose.lean += (gp.lean ?? 0) * k;
		pose.roll += (gp.roll ?? 0) * k;
		pose.bob += (gp.bob ?? 0) * k;
		pose.headYaw += (gp.headYaw ?? 0) * k;
		pose.headPitch += (gp.headPitch ?? 0) * k;
		pose.headRoll += (gp.headRoll ?? 0) * k;
		pose.leg1 += (gp.leg1 ?? 0) * k;
	}
	pose.headPitch = clamp(pose.headPitch, -0.6, 0.65);
	return pose;
}

export type EyeShape = 'open' | 'big' | 'small' | 'happy' | 'line';
export type MouthShape = 'smile' | 'grin' | 'o' | 'sad' | 'flat';

export interface Face {
	eyes: EyeShape;
	/** 0 뜸 ~ 1 감음 */
	blink: number;
	mouth: MouthShape;
	/** 입 크기 (말할 때, 씹을 때 움직인다) */
	mouthOpen: number;
	browLift: number;
	/** + 면 눈썹 안쪽이 올라간다 (슬픔) */
	browTilt: number;
	blush: number;
	/** 눈동자 이동 (-1~1) */
	lookX: number;
	lookY: number;
}

/** 깜빡임: 사람마다 주기가 다르고, 고개를 크게 돌릴 때도 깜빡인다 */
export function blinkAt(time: number, seed: number, shyness: number): number {
	const period = 2.4 + seed * 2.4 - shyness * 0.6;
	const local = (time + seed * 7.3) % period;
	const tri = (x: number) => (x < 0 || x > 0.14 ? 0 : 1 - Math.abs(x - 0.07) / 0.07);
	const double = seed > 0.6 ? tri(local - 0.22) : 0;
	return Math.max(tri(local), double);
}

export function computeFace(ch: Character, time: number, seed: number): Face {
	const f: Face = {
		eyes: 'open',
		blink: blinkAt(time, seed, ch.personality.shyness),
		mouth: 'smile',
		mouthOpen: 0.8,
		browLift: 0,
		browTilt: 0,
		blush: ch.blush,
		lookX: clamp(ch.eyeYaw / 0.35, -1, 1),
		lookY: clamp(-ch.eyePitch / 0.2, -1, 1),
	};
	switch (ch.expression) {
		case 'neutral':
			break;
		case 'smile':
			f.mouthOpen = 1.1;
			break;
		case 'happy':
			f.eyes = 'happy';
			f.mouth = 'grin';
			f.mouthOpen = 1;
			f.blink = 0;
			break;
		case 'shy':
			f.mouthOpen = 0.55;
			f.blush = Math.max(f.blush, 0.6);
			f.lookY = Math.min(f.lookY, -0.5);
			f.browTilt = 0.15;
			break;
		case 'surprised':
			f.eyes = 'big';
			f.mouth = 'o';
			f.mouthOpen = 1;
			f.browLift = 1;
			f.blink = 0;
			break;
		case 'sad':
			f.mouth = 'sad';
			f.browTilt = 0.5;
			f.lookY = Math.min(f.lookY, -0.3);
			break;
		case 'blank':
			f.eyes = 'small';
			f.mouth = 'flat';
			f.browLift = 0.5;
			break;
		case 'moved':
			f.eyes = 'big';
			f.mouth = 'grin';
			f.mouthOpen = 0.6;
			f.browTilt = 0.3;
			break;
		case 'chew':
			f.eyes = seed > 0.5 ? 'happy' : 'open';
			f.mouth = 'o';
			f.mouthOpen = 0.45 + 0.35 * Math.abs(Math.sin(time * 9));
			break;
		case 'talk': {
			f.mouth = 'o';
			const o = Math.sin(time * 15 + Math.sin(time * 4.3) * 2);
			f.mouthOpen = 0.35 + 0.55 * Math.max(0, o);
			break;
		}
		case 'yawn':
			f.eyes = 'line';
			f.mouth = 'o';
			f.mouthOpen = 1.7;
			f.blink = 0;
			break;
	}
	return f;
}
