/**
 * 궁합다방 연출 패키지. 본 서비스에 합칠 때는 이 파일이 내보내는 것만 쓴다.
 * 사주 계산은 하지 않는다: MeetingScript(참가자, 궁합 점수, 선택)를 받아 재생만 한다.
 */
export { TeaMeetingStage, STAGE_WIDTH, STAGE_HEIGHT, type TeaMeetingStageProps } from './scene/TeaMeetingStage';
export { LOOKS, ELEMENT_COLOR, type Look, type HairStyle } from './scene/looks';
export { Simulation, PHASES, type Phase, type Violation } from './engine';
export type { WorldEvent } from './engine/world';
export { resolveOutcome, rankFor, scoreOf, type MeetingScript, type Participant, type Personality, type Outcome, type Group, type Side, type Gender, type Element } from './script';
export { PRESET_PARTICIPANTS, PRESET_SCORES, SCENARIOS, presetScript, type ScenarioKey } from './presets';
