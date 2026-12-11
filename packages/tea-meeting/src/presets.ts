import type { MeetingScript, Participant } from './script';

/** 기본 캐릭터 8명 (프로토타입용). 왼쪽 넷은 주최 측(실제 고객), 오른쪽 넷은 상대(가상). 외형 키는 scene/looks.ts와 맞춘다 */
export const PRESET_PARTICIPANTS: Participant[] = [
	{
		id: 'doyun',
		name: '강도윤',
		side: 'left',
		gender: 'male',
		look: 'doyun',
		personality: { boldness: 0.9, shyness: 0.1, expressiveness: 0.7, restlessness: 0.4 },
		badge: { zodiac: '말', element: '화' },
		intro: '헬스 트레이너 강도윤입니다! 운동 같이 하실 분?',
	},
	{
		id: 'seojun',
		name: '이서준',
		side: 'left',
		gender: 'male',
		look: 'seojun',
		personality: { boldness: 0.2, shyness: 0.85, expressiveness: 0.3, restlessness: 0.5 },
		badge: { zodiac: '토끼', element: '수' },
		intro: '저, 저는… 개발하는 이서준입니다…',
	},
	{
		id: 'taeo',
		name: '박태오',
		side: 'left',
		gender: 'male',
		look: 'taeo',
		personality: { boldness: 0.6, shyness: 0.2, expressiveness: 0.9, restlessness: 0.7 },
		badge: { zodiac: '돼지', element: '토' },
		intro: '요리하는 박태오예요~ 짜장면 하나는 자신 있어요!',
	},
	{
		id: 'minho',
		name: '정민호',
		side: 'left',
		gender: 'male',
		look: 'minho',
		personality: { boldness: 0.55, shyness: 0.3, expressiveness: 0.55, restlessness: 0.6 },
		badge: { zodiac: '원숭이', element: '금' },
		intro: '사진 찍는 정민호예요. 오늘 분위기 좋네요!',
	},
	{
		id: 'jia',
		name: '한지아',
		side: 'right',
		gender: 'female',
		look: 'jia',
		personality: { boldness: 0.75, shyness: 0.15, expressiveness: 0.35, restlessness: 0.2 },
		badge: { zodiac: '용', element: '금' },
		intro: '변호사 한지아입니다. 반갑습니다.',
	},
	{
		id: 'harin',
		name: '윤하린',
		side: 'right',
		gender: 'female',
		look: 'harin',
		personality: { boldness: 0.35, shyness: 0.4, expressiveness: 0.75, restlessness: 0.8 },
		badge: { zodiac: '양', element: '목' },
		intro: '그림 그리는 윤하린이에요. 창밖이 예쁘네요…',
	},
	{
		id: 'sua',
		name: '최수아',
		side: 'right',
		gender: 'female',
		look: 'sua',
		personality: { boldness: 0.4, shyness: 0.55, expressiveness: 0.8, restlessness: 0.3 },
		badge: { zodiac: '닭', element: '목' },
		intro: '간호사 최수아예요. 오늘 잘 부탁드려요!',
	},
	{
		id: 'yuna',
		name: '오유나',
		side: 'right',
		gender: 'female',
		look: 'yuna',
		personality: { boldness: 0.5, shyness: 0.5, expressiveness: 0.65, restlessness: 0.25 },
		badge: { zodiac: '쥐', element: '수' },
		intro: '초등학교 선생님 오유나예요. 반가워요!',
	},
];

/** scores[왼쪽][오른쪽]. 오른쪽 사람마다 가장 높은 왼쪽 사람에게 매칭된다 */
export const PRESET_SCORES: MeetingScript['scores'] = {
	doyun: { jia: 54, harin: 11, sua: 93, yuna: 47 },
	seojun: { jia: 38, harin: 85, sua: 42, yuna: 33 },
	taeo: { jia: 95, harin: 49, sua: 75, yuna: 61 },
	minho: { jia: 66, harin: 27, sua: 58, yuna: 89 },
};

export type ScenarioKey = 'spread' | 'pair' | 'split' | 'all';

/** 모든 경우의 연출을 확인하기 위한 점수 모음 */
export const SCENARIOS: Record<ScenarioKey, { label: string; scores: MeetingScript['scores'] }> = {
	spread: { label: '1:1 네 탁자', scores: PRESET_SCORES },
	pair: {
		label: '한 명에게 둘',
		scores: {
			doyun: { jia: 54, harin: 11, sua: 62, yuna: 47 },
			seojun: { jia: 38, harin: 85, sua: 40, yuna: 33 },
			taeo: { jia: 95, harin: 49, sua: 88, yuna: 61 },
			minho: { jia: 66, harin: 27, sua: 58, yuna: 89 },
		},
	},
	split: {
		label: '둘씩 두 탁자',
		scores: {
			doyun: { jia: 54, harin: 21, sua: 62, yuna: 47 },
			seojun: { jia: 38, harin: 70, sua: 40, yuna: 33 },
			taeo: { jia: 95, harin: 49, sua: 88, yuna: 61 },
			minho: { jia: 66, harin: 82, sua: 58, yuna: 89 },
		},
	},
	all: {
		label: '한 명에게 넷',
		scores: {
			doyun: { jia: 54, harin: 21, sua: 72, yuna: 47 },
			seojun: { jia: 38, harin: 70, sua: 42, yuna: 33 },
			taeo: { jia: 95, harin: 78, sua: 88, yuna: 91 },
			minho: { jia: 66, harin: 27, sua: 58, yuna: 64 },
		},
	},
};

/** teams: 한쪽 인원 (2~4팀). 양쪽 앞에서부터 그 수만큼 고른다 */
export function presetScript(scenario: ScenarioKey, seed: number, teams = 4): MeetingScript {
	const sc = SCENARIOS[scenario] ?? SCENARIOS.spread;
	const n = Math.max(2, Math.min(4, Math.round(teams)));
	const left = PRESET_PARTICIPANTS.filter((p) => p.side === 'left').slice(0, n);
	const right = PRESET_PARTICIPANTS.filter((p) => p.side === 'right').slice(0, n);
	const keep = new Set(right.map((p) => p.id));
	const scores: MeetingScript['scores'] = {};
	for (const l of left) scores[l.id] = Object.fromEntries(Object.entries(sc.scores[l.id] ?? {}).filter(([r]) => keep.has(r)));
	return { seed, participants: [...left, ...right], scores };
}
