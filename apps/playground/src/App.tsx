import { presetScript, SCENARIOS, STAGE_HEIGHT, STAGE_WIDTH, TeaMeetingStage, type ScenarioKey, type Simulation, type Violation } from '@yasaju/tea-meeting';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

const params = new URLSearchParams(location.search);
const SPEEDS = [0.5, 1, 2, 4];

/**
 * 연출 확인용 화면. 게임 화면은 390×844로 고정이고, 조작판은 그 옆(좁으면 아래)에 둔다.
 * 주소 옵션: ?scenario=all&teams=3&seed=7&speed=2&debug=1&at=60&ui=0
 */
export function App() {
	const [scenario, setScenario] = useState<ScenarioKey>((params.get('scenario') as ScenarioKey) ?? 'spread');
	const [teams, setTeams] = useState(Number(params.get('teams') ?? 4));
	const [seed, setSeed] = useState(Number(params.get('seed') ?? 1));
	const [speed, setSpeed] = useState(Number(params.get('speed') ?? 1));
	const [paused, setPaused] = useState(params.get('paused') === '1');
	const [debug, setDebug] = useState(params.get('debug') === '1');
	const [run, setRun] = useState(0);
	const showUi = params.get('ui') !== '0';
	const script = useMemo(() => presetScript(scenario, seed, teams), [scenario, seed, teams, run]);

	const simRef = useRef<Simulation | null>(null);
	const [info, setInfo] = useState({ time: 0, phase: '', violations: [] as Violation[] });
	const onReady = useCallback((sim: Simulation) => {
		simRef.current = sim;
		const at = Number(params.get('at') ?? 0);
		// 원하는 시각까지 미리 돌려 둔다 (화면 확인용)
		if (at > 0 && sim.world.time < at) {
			while (sim.world.time < at && !sim.world.finished) sim.stepOnce();
		}
	}, []);

	useEffect(() => {
		const id = setInterval(() => {
			const sim = simRef.current;
			if (!sim) return;
			setInfo({ time: sim.world.time, phase: sim.world.phase, violations: [...sim.checker.violations] });
		}, 250);
		return () => clearInterval(id);
	}, []);

	useEffect(() => {
		(window as unknown as { __sim?: () => Simulation | null }).__sim = () => simRef.current;
	}, []);

	const stage = (
		<TeaMeetingStage
			key={`${scenario}:${teams}:${seed}:${run}`}
			script={script}
			speed={speed}
			paused={paused}
			debug={debug}
			onReady={onReady}
			style={{ borderRadius: showUi ? 24 : 0, boxShadow: showUi ? '0 10px 40px rgba(0,0,0,.5)' : 'none' }}
		/>
	);
	if (!showUi) return stage;

	return (
		<div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, justifyContent: 'center', alignItems: 'flex-start', padding: 20 }}>
			<div style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT, flex: 'none' }}>{stage}</div>
			<div style={{ width: 300, display: 'flex', flexDirection: 'column', gap: 14, fontSize: 14 }}>
				<h1 style={{ fontSize: 18, margin: 0, color: '#ffe7b0' }}>궁합다방 · 동작 확인</h1>

				<Section title="팀 수 (한쪽 인원)">
					<div style={{ display: 'flex', gap: 6 }}>
						{[2, 3, 4].map((n) => (
							<Btn key={n} active={n === teams} onClick={() => setTeams(n)}>
								{n}팀 ({n}:{n})
							</Btn>
						))}
					</div>
				</Section>

				<Section title="결과">
					<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
						{(Object.keys(SCENARIOS) as ScenarioKey[]).map((k) => (
							<Btn key={k} active={k === scenario} onClick={() => setScenario(k)}>
								{SCENARIOS[k].label}
							</Btn>
						))}
					</div>
				</Section>

				<Section title="연출 씨앗">
					<div style={{ display: 'flex', gap: 6 }}>
						<input
							type="number"
							value={seed}
							onChange={(e) => setSeed(Number(e.target.value) || 0)}
							style={{ flex: 1, background: '#1f1a28', color: '#eee', border: '1px solid #3a3346', borderRadius: 8, padding: '6px 8px', fontSize: 14 }}
						/>
						<Btn onClick={() => setSeed(Math.floor(Math.random() * 10000))}>무작위</Btn>
					</div>
				</Section>

				<Section title="재생">
					<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
						<Btn onClick={() => setPaused((p) => !p)}>{paused ? '▶ 재생' : '❚❚ 멈춤'}</Btn>
						<Btn onClick={() => setRun((r) => r + 1)}>처음부터</Btn>
						{SPEEDS.map((s) => (
							<Btn key={s} active={s === speed} onClick={() => setSpeed(s)}>
								×{s}
							</Btn>
						))}
					</div>
					<label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
						<input type="checkbox" checked={debug} onChange={(e) => setDebug(e.target.checked)} /> 길과 시선 보기
					</label>
					<div style={{ marginTop: 8, color: '#b8adc6' }}>
						{info.phase} · {info.time.toFixed(1)}초
					</div>
				</Section>

				<Section title={`자연스러움 검사 (${info.violations.length})`}>
					{info.violations.length === 0 ? (
						<div style={{ color: '#7cc98a' }}>위반 없음</div>
					) : (
						<ul style={{ margin: 0, paddingLeft: 18, maxHeight: 220, overflow: 'auto', color: '#ff9f9f' }}>
							{info.violations.slice(-30).map((v, i) => (
								<li key={i}>
									{v.t.toFixed(1)}s {v.rule} {v.ids.join(', ')} {v.detail}
								</li>
							))}
						</ul>
					)}
				</Section>
			</div>
		</div>
	);
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
	return (
		<div style={{ background: '#17131e', border: '1px solid #2a2433', borderRadius: 12, padding: 12 }}>
			<div style={{ fontSize: 12, color: '#9b90a8', marginBottom: 8 }}>{title}</div>
			{children}
		</div>
	);
}

function Btn({ children, onClick, active }: { children: React.ReactNode; onClick: () => void; active?: boolean }) {
	const s: CSSProperties = {
		background: active ? '#ff6b8b' : '#262030',
		color: active ? '#fff' : '#e6dcef',
		border: '1px solid ' + (active ? '#ff6b8b' : '#3a3346'),
		borderRadius: 8,
		padding: '7px 10px',
		fontSize: 13,
		cursor: 'pointer',
		fontWeight: 600,
	};
	return (
		<button type="button" style={s} onClick={onClick}>
			{children}
		</button>
	);
}
