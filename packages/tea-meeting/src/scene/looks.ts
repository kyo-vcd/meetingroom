/** 캐릭터 외형. 참가자의 look 키로 고른다 */

export type HairStyle = 'short' | 'glasses' | 'bandana' | 'bob' | 'wavy' | 'pony' | 'cap' | 'baseball' | 'straight';

/** 윗옷 모양 */
export type Outfit = 'shirt' | 'track' | 'hoodie' | 'apron' | 'blazer' | 'sweater' | 'cardigan' | 'striped' | 'blouse';

export interface Look {
	hair: string;
	/** 윗옷 (겉옷) */
	top: string;
	bottom: string;
	style: HairStyle;
	outfit?: Outfit;
	/** 겉옷 안에 보이는 옷 */
	inner?: string;
	/** 줄무늬, 소매 끝, 앞치마, 끈 */
	trim?: string;
	/** 모자, 두건, 머리띠, 리본 */
	hat?: string;
	skin?: string;
	shoes?: string;
	/** 운동화 밑창 (없으면 구두) */
	sole?: string;
	/** 반바지 + 양말 색 */
	shorts?: string;
	/** 바짓단을 접어 올림 */
	rolled?: boolean;
	earrings?: string;
	/** 굵은 윗눈꺼풀과 속눈썹 */
	lashes?: boolean;
}

export const ELEMENT_COLOR = { 목: '#7cc98a', 화: '#f07a7a', 토: '#f2c94c', 금: '#f2f2f2', 수: '#6fa8e8' } as const;

export const LOOKS: Record<string, Look> = {
	doyun: {
		hair: '#2e2320',
		style: 'short',
		outfit: 'track',
		top: '#3f7fd9',
		inner: '#3a3a42',
		trim: '#ffffff',
		bottom: '#2b2d36',
		shorts: '#ffffff',
		shoes: '#ef6a5a',
		sole: '#fbf7f2',
	},
	seojun: {
		hair: '#231d26',
		style: 'glasses',
		outfit: 'hoodie',
		top: '#e2a93e',
		trim: '#fffaf0',
		bottom: '#6e6a5e',
		shoes: '#3b4a6b',
		sole: '#f4efe8',
	},
	taeo: {
		hair: '#6b4a3a',
		style: 'bandana',
		outfit: 'apron',
		top: '#86bde6',
		trim: '#f4ead8',
		hat: '#3d5a99',
		bottom: '#5a4436',
		rolled: true,
		shoes: '#7a4a2e',
	},
	minho: {
		hair: '#392820',
		style: 'baseball',
		outfit: 'striped',
		top: '#fff0d2',
		trim: '#167c7d',
		hat: '#167c7d',
		bottom: '#c7ab80',
		rolled: true,
		shoes: '#287675',
		sole: '#fbf4df',
	},
	jia: {
		hair: '#1f1a22',
		style: 'bob',
		outfit: 'blazer',
		top: '#c79a6e',
		inner: '#2b2b33',
		bottom: '#3a3a46',
		shoes: '#2a2228',
		earrings: '#e8c25a',
		lashes: true,
	},
	harin: {
		hair: '#a8754f',
		style: 'wavy',
		outfit: 'sweater',
		top: '#b9a3e3',
		trim: '#f6efe2',
		hat: '#e0604f',
		bottom: '#6f8fbf',
		rolled: true,
		shoes: '#f4d36b',
		sole: '#fbf7f2',
		lashes: true,
	},
	sua: {
		hair: '#5a3a2a',
		style: 'pony',
		outfit: 'cardigan',
		top: '#9fd8c8',
		inner: '#ffffff',
		trim: '#7fc4b2',
		hat: '#ffd25c',
		bottom: '#f3eee8',
		shoes: '#ffffff',
		sole: '#e8e2dc',
		lashes: true,
	},
	yuna: {
		hair: '#58302f',
		style: 'straight',
		outfit: 'blouse',
		top: '#ec86a5',
		inner: '#874662',
		trim: '#fff1ec',
		hat: '#ca527b',
		bottom: '#efd9dc',
		shoes: '#874662',
		lashes: true,
	},
};

export function lookFor(key: string): Look {
	return LOOKS[key] ?? { hair: '#3b2b26', top: '#bbbbbb', bottom: '#4a4f6a', style: 'short' };
}
