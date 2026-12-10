/** 연출 엔진이 받는 입력. 본 서비스에서는 사주 엔진 결과로 채우고, 프로토타입에서는 직접 만든다. */

export type Element = '목' | '화' | '토' | '금' | '수';
export type Gender = 'male' | 'female';

export interface Personality {
	/** 대담함 0~1: 걸음 속도, 시선 유지, 몸짓 크기 */
	boldness: number;
	/** 수줍음 0~1: 시선 피하기, 반응 지연 */
	shyness: number;
	/** 표현력 0~1: 리액션 크기와 빈도 */
	expressiveness: number;
	/** 산만함 0~1: 대기 동작을 바꾸는 주기 */
	restlessness: number;
}

export interface Participant {
	id: string;
	name: string;
	gender: Gender;
	/** 캐릭터 외형 키 */
	look: string;
	personality: Personality;
	badge: { zodiac: string; element: Element };
	/** 자기소개 대사. 없으면 기본 문구 */
	intro?: string;
}

export interface MeetingScript {
	/** 연출 무작위의 씨앗. 같은 값이면 같은 연출 */
	seed: number;
	participants: Participant[];
	/** scores[남자 id][여자 id] = 0~100. 궁합은 양방향이 같다 */
	scores: Record<string, Record<string, number>>;
	/** 누가 누구를 골랐는지 */
	picks: Record<string, string>;
}

export interface Outcome {
	/** [남자 id, 여자 id], 남자 참가 순서대로 */
	couples: [string, string][];
	/** 커플이 되지 못한 사람, 참가 순서대로 */
	solos: string[];
	/** 각자 받은 선택 (고른 사람 id 목록) */
	received: Record<string, string[]>;
}

/** 서로를 고른 경우에만 커플이다. */
export function resolveOutcome(script: MeetingScript): Outcome {
	const { participants, picks } = script;
	const received: Record<string, string[]> = {};
	for (const p of participants) received[p.id] = [];
	for (const p of participants) {
		const target = picks[p.id];
		if (target && received[target]) received[target].push(p.id);
	}
	const couples: [string, string][] = [];
	const paired = new Set<string>();
	for (const p of participants) {
		if (p.gender !== 'male') continue;
		const target = picks[p.id];
		if (target && picks[target] === p.id) {
			couples.push([p.id, target]);
			paired.add(p.id);
			paired.add(target);
		}
	}
	const solos = participants.filter((p) => !paired.has(p.id)).map((p) => p.id);
	return { couples, solos, received };
}

export function scoreOf(script: MeetingScript, a: string, b: string): number {
	return script.scores[a]?.[b] ?? script.scores[b]?.[a] ?? 50;
}
