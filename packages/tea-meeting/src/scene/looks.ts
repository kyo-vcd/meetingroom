/** 캐릭터 외형. 참가자의 look 키로 고른다. 나중에 GLB 모델로 바꿔도 키는 그대로 쓴다 */

export type HairStyle = 'short' | 'glasses' | 'bandana' | 'bob' | 'wavy' | 'pony' | 'cap';

export interface Look {
	hair: string;
	top: string;
	bottom: string;
	style: HairStyle;
	skin?: string;
	/** 가슴 띠 */
	band?: string;
	shoes?: string;
	/** 굵은 윗눈꺼풀과 속눈썹 */
	lashes?: boolean;
}

export const ELEMENT_COLOR = { 목: '#7cc98a', 화: '#f07a7a', 토: '#f2c94c', 금: '#f2f2f2', 수: '#6fa8e8' } as const;

export const LOOKS: Record<string, Look> = {
	doyun: { hair: '#3b2b26', top: ELEMENT_COLOR.화, bottom: '#3d4766', style: 'short', band: '#ffffff' },
	seojun: { hair: '#2b2430', top: ELEMENT_COLOR.수, bottom: '#5a5f73', style: 'glasses' },
	taeo: { hair: '#6b4a3a', top: ELEMENT_COLOR.토, bottom: '#4b5a4a', style: 'bandana' },
	jia: { hair: '#1f1a22', top: ELEMENT_COLOR.금, bottom: '#3a3a4a', style: 'bob', band: '#2e3b5e', lashes: true },
	harin: { hair: '#a8754f', top: ELEMENT_COLOR.목, bottom: '#6b5a8a', style: 'wavy', lashes: true },
	sua: { hair: '#5a3a2a', top: '#ffc6d9', bottom: '#7a6a8a', style: 'pony', lashes: true },
	delivery: { hair: '#2b2430', top: '#3f6fb5', bottom: '#2e3b5e', style: 'cap' },
};

export function lookFor(key: string): Look {
	return LOOKS[key] ?? { hair: '#3b2b26', top: '#bbbbbb', bottom: '#4a4f6a', style: 'short' };
}
