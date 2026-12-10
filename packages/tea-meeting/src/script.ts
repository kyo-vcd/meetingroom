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

/** 왼쪽은 주최 측(실제 고객), 오른쪽은 상대(가상 인물) */
export type Side = 'left' | 'right';

export interface Participant {
	id: string;
	name: string;
	side: Side;
	/** 외형과 몸짓에만 쓴다. 매칭과는 상관없다 */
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
	/** scores[왼쪽 id][오른쪽 id] = 사주 궁합 0~100. 양방향이 같다 */
	scores: Record<string, Record<string, number>>;
	/** 이 점수보다 낮으면 매칭하지 않는다 (없으면 모두 매칭) */
	minScore?: number;
}

/** 한 탁자에 앉는 무리: 왼쪽 한 명과 그에게 매칭된 오른쪽 사람들 */
export interface Group {
	host: string;
	/** 점수 높은 순 */
	guests: string[];
}

export interface Outcome {
	/** 왼쪽 참가 순서대로 */
	groups: Group[];
	/** 아무와도 매칭되지 않은 사람, 참가 순서대로 */
	solos: string[];
	/** 오른쪽 id → 매칭된 왼쪽 id */
	matchOf: Record<string, string>;
}

/**
 * 사주 점수로 매칭한다. 오른쪽 사람은 저마다 점수가 가장 높은 왼쪽 사람에게 간다.
 * 그래서 왼쪽 한 사람에게 여럿이 몰릴 수 있다. 점수가 같으면 참가 순서가 앞선 쪽.
 */
export function resolveOutcome(script: MeetingScript): Outcome {
	const left = script.participants.filter((p) => p.side === 'left').map((p) => p.id);
	const right = script.participants.filter((p) => p.side === 'right').map((p) => p.id);
	const matchOf: Record<string, string> = {};
	for (const r of right) {
		let best: string | null = null;
		let bestScore = -Infinity;
		for (const l of left) {
			const s = scoreOf(script, l, r);
			if (s > bestScore) {
				best = l;
				bestScore = s;
			}
		}
		if (best && bestScore >= (script.minScore ?? -Infinity)) matchOf[r] = best;
	}
	const groups: Group[] = [];
	for (const l of left) {
		const guests = right.filter((r) => matchOf[r] === l).sort((a, b) => scoreOf(script, l, b) - scoreOf(script, l, a));
		if (guests.length) groups.push({ host: l, guests });
	}
	const matched = new Set(groups.flatMap((g) => [g.host, ...g.guests]));
	const solos = script.participants.filter((p) => !matched.has(p.id)).map((p) => p.id);
	return { groups, solos, matchOf };
}

/** 오른쪽 사람이 매긴 왼쪽 사람 순위 (점수 높은 순) */
export function rankFor(script: MeetingScript, rightId: string): string[] {
	const left = script.participants.filter((p) => p.side === 'left').map((p) => p.id);
	return [...left].sort((a, b) => scoreOf(script, b, rightId) - scoreOf(script, a, rightId));
}

export function scoreOf(script: MeetingScript, a: string, b: string): number {
	return script.scores[a]?.[b] ?? script.scores[b]?.[a] ?? 50;
}
