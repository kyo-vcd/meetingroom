/** 캐릭터가 할 수 있는 몸짓, 표정, 이모트. 엔진은 이름과 길이만 알고, 모양은 scene/pose.ts가 정한다. */

export const GESTURES = {
	talk: { dur: 2.4 },
	nod: { dur: 0.9 },
	laugh: { dur: 1.2 },
	surprise: { dur: 1.1 },
	coverMouth: { dur: 1.5 },
	clap: { dur: 1.2 },
	sigh: { dur: 1.7 },
	shrug: { dur: 1.1 },
	chin: { dur: 2.4 },
	tapFinger: { dur: 1.6 },
	hairFlip: { dur: 1.1 },
	wave: { dur: 1.3 },
	drink: { dur: 2.6 },
	sip: { dur: 1.6 },
	eat: { dur: 1.9 },
	lookAround: { dur: 1.8 },
	fidget: { dur: 1.7 },
	footTap: { dur: 1.4 },
	sway: { dur: 2.0 },
	yawn: { dur: 1.7 },
	putDown: { dur: 0.9 },
	bow: { dur: 0.9 },
	scratchHead: { dur: 1.3 },
	throwHeart: { dur: 0.7 },
	awkwardLaugh: { dur: 1.5 },
	offerHand: { dur: 1.1 },
	hesitate: { dur: 0.9 },
} as const;

export type GestureName = keyof typeof GESTURES;

export type Expression = 'neutral' | 'smile' | 'happy' | 'shy' | 'surprised' | 'sad' | 'blank' | 'moved' | 'chew' | 'talk' | 'yawn';

export type EmoteKind = 'heart' | 'cloud' | 'sweat' | 'sparkle' | 'exclaim' | 'question' | 'dots';

export type HeldProp = 'cup' | 'chopsticks' | 'box' | null;

/** 몸짓을 하는 동안 손에 드는 소품 */
export const GESTURE_PROP: Partial<Record<GestureName, HeldProp>> = {
	drink: 'cup',
	sip: 'cup',
	eat: 'chopsticks',
};

/** 몸짓에 어울리는 표정 (따로 정하지 않았을 때) */
export const GESTURE_EXPRESSION: Partial<Record<GestureName, Expression>> = {
	talk: 'talk',
	laugh: 'happy',
	surprise: 'surprised',
	coverMouth: 'surprised',
	clap: 'happy',
	sigh: 'sad',
	eat: 'chew',
	yawn: 'yawn',
	awkwardLaugh: 'smile',
	throwHeart: 'smile',
};
