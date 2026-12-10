import type { MeetingScript, Participant } from './script';

/** 기본 캐릭터 6명 (프로토타입용). 외형 키는 scene/looks.ts와 맞춘다 */
export const PRESET_PARTICIPANTS: Participant[] = [
	{
		id: 'doyun',
		name: '강도윤',
		gender: 'male',
		look: 'doyun',
		personality: { boldness: 0.9, shyness: 0.1, expressiveness: 0.7, restlessness: 0.4 },
		badge: { zodiac: '말', element: '화' },
		intro: '헬스 트레이너 강도윤입니다! 운동 같이 하실 분?',
	},
	{
		id: 'seojun',
		name: '이서준',
		gender: 'male',
		look: 'seojun',
		personality: { boldness: 0.2, shyness: 0.85, expressiveness: 0.3, restlessness: 0.5 },
		badge: { zodiac: '토끼', element: '수' },
		intro: '저, 저는… 개발하는 이서준입니다…',
	},
	{
		id: 'taeo',
		name: '박태오',
		gender: 'male',
		look: 'taeo',
		personality: { boldness: 0.6, shyness: 0.2, expressiveness: 0.9, restlessness: 0.7 },
		badge: { zodiac: '돼지', element: '토' },
		intro: '요리하는 박태오예요~ 짜장면 하나는 자신 있어요!',
	},
	{
		id: 'jia',
		name: '한지아',
		gender: 'female',
		look: 'jia',
		personality: { boldness: 0.75, shyness: 0.15, expressiveness: 0.35, restlessness: 0.2 },
		badge: { zodiac: '용', element: '금' },
		intro: '변호사 한지아입니다. 반갑습니다.',
	},
	{
		id: 'harin',
		name: '윤하린',
		gender: 'female',
		look: 'harin',
		personality: { boldness: 0.35, shyness: 0.4, expressiveness: 0.75, restlessness: 0.8 },
		badge: { zodiac: '양', element: '목' },
		intro: '그림 그리는 윤하린이에요. 창밖이 예쁘네요…',
	},
	{
		id: 'sua',
		name: '최수아',
		gender: 'female',
		look: 'sua',
		personality: { boldness: 0.4, shyness: 0.55, expressiveness: 0.8, restlessness: 0.3 },
		badge: { zodiac: '닭', element: '목' },
		intro: '간호사 최수아예요. 오늘 잘 부탁드려요!',
	},
];

export const PRESET_SCORES: MeetingScript['scores'] = {
	doyun: { jia: 54, harin: 11, sua: 93 },
	seojun: { jia: 38, harin: 85, sua: 42 },
	taeo: { jia: 95, harin: 49, sua: 75 },
};

export type ScenarioKey = 'three' | 'two' | 'rush' | 'none';

/** 모든 경우의 동작을 확인하기 위한 결과 모음 */
export const SCENARIOS: Record<ScenarioKey, { label: string; picks: Record<string, string> }> = {
	three: {
		label: '3커플',
		picks: { doyun: 'sua', sua: 'doyun', seojun: 'harin', harin: 'seojun', taeo: 'jia', jia: 'taeo' },
	},
	two: {
		label: '2커플',
		picks: { doyun: 'sua', sua: 'doyun', taeo: 'jia', jia: 'taeo', seojun: 'harin', harin: 'taeo' },
	},
	rush: {
		label: '한 명에게 몰림',
		picks: { doyun: 'sua', seojun: 'sua', taeo: 'sua', sua: 'taeo', jia: 'doyun', harin: 'seojun' },
	},
	none: {
		label: '전원 솔로',
		picks: { doyun: 'jia', jia: 'seojun', seojun: 'sua', sua: 'taeo', taeo: 'harin', harin: 'doyun' },
	},
};

export function presetScript(scenario: ScenarioKey, seed: number): MeetingScript {
	return {
		seed,
		participants: PRESET_PARTICIPANTS,
		scores: PRESET_SCORES,
		picks: SCENARIOS[scenario].picks,
	};
}
