import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { forwardRef, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import * as THREE from 'three';
import { Simulation } from '../engine';
import type { Phase, WorldEvent } from '../engine/world';
import type { MeetingScript } from '../script';
import { CameraRig, SHOTS } from './camera';
import { ChibiRig } from './chibi';
import { hasSprite, SpriteRig } from './sprite2d';
import { DebugLayer } from './debug';
import { StageFx } from './effects';
import { FONT } from './materials';
import { BubbleLayer, OVERLAY_CSS } from './overlay';
import { buildRoom, CAFE_SET, CLOSEUP_WALLS, MEETING_ONLY, SHOP_BACK, SHOP_ROOF } from './room';

/** 화면 크기는 모바일 세로로 고정 */
export const STAGE_WIDTH = 390;
export const STAGE_HEIGHT = 844;

export interface TeaMeetingStageProps {
	script: MeetingScript;
	/** 재생 속도 배율 */
	speed?: number;
	paused?: boolean;
	/** 길 그래프, 걷는 길, 시선 선 */
	debug?: boolean;
	onEvent?: (e: WorldEvent) => void;
	onFinish?: () => void;
	/** 엔진에 직접 접근해야 할 때 (플레이그라운드의 위반 목록 등) */
	onReady?: (sim: Simulation) => void;
	style?: CSSProperties;
}

interface Hud {
	phase: Phase;
	compatVisible: boolean;
	compatRevealed: number;
}

/** 궁합다방 한 판. script만 주면 처음부터 끝까지 재생한다 */
export function TeaMeetingStage({ script, speed = 1, paused = false, debug = false, onEvent, onFinish, onReady, style }: TeaMeetingStageProps) {
	const sim = useMemo(() => new Simulation(script, { check: true }), [script]);
	const overlayRef = useRef<HTMLDivElement>(null);
	const curtainRef = useRef<HTMLDivElement>(null);
	const [hud, setHud] = useState<Hud>({ phase: 'entrance', compatVisible: false, compatRevealed: 0 });
	const cbs = useRef({ onEvent, onFinish });
	cbs.current = { onEvent, onFinish };

	useEffect(() => {
		onReady?.(sim);
		let finished = false;
		return sim.world.onEvent((e) => {
			cbs.current.onEvent?.(e);
			if (e.type === 'phase' && e.phase === 'done' && !finished) {
				finished = true;
				cbs.current.onFinish?.();
			}
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [sim]);

	const shot = SHOTS.overview;
	return (
		<div
			style={{
				position: 'relative',
				width: STAGE_WIDTH,
				height: STAGE_HEIGHT,
				overflow: 'hidden',
				background: '#1b1622',
				fontFamily: FONT,
				userSelect: 'none',
				...style,
			}}
		>
			<style>{OVERLAY_CSS}</style>
			<Canvas
				shadows="percentage"
				flat
				dpr={[1, 2]}
				camera={{ fov: shot.fov, position: shot.pos, near: 0.1, far: 60 }}
				gl={{ antialias: true, preserveDrawingBuffer: true }}
				style={{ position: 'absolute', inset: 0 }}
			>
				<StageScene sim={sim} speed={speed} paused={paused} debug={debug} overlay={overlayRef} curtain={curtainRef} onHud={setHud} />
			</Canvas>
			<div ref={overlayRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
			<HudView hud={hud} sim={sim} />
			<Curtain ref={curtainRef} />
		</div>
	);
}

function StageScene({
	sim,
	speed,
	paused,
	debug,
	overlay,
	curtain,
	onHud,
}: {
	sim: Simulation;
	speed: number;
	paused: boolean;
	debug: boolean;
	overlay: React.RefObject<HTMLDivElement | null>;
	curtain: React.RefObject<HTMLDivElement | null>;
	onHud: (h: Hud) => void;
}) {
	const { scene, camera, size } = useThree();
	const world = sim.world;
	const parts = useMemo(() => {
		const room = buildRoom(world.stage);
		const rigs = [...world.chars.values()].map((ch) => (hasSprite(ch.lookKey) ? new SpriteRig(ch) : new ChibiRig(ch)));
		const fx = new StageFx(world);
		const dbg = new DebugLayer(world);
		const upper = room.getObjectByName(CLOSEUP_WALLS)!;
		const shopBack = room.getObjectByName(SHOP_BACK)!;
		const shopRoof = room.getObjectByName(SHOP_ROOF)!;
		const cafe = room.getObjectByName(CAFE_SET)!;
		const meetingOnly = room.getObjectByName(MEETING_ONLY)!;
		// 카운터 뒤 스툴은 앉은 사람이 있을 때만 보인다 (시안처럼 빈 스툴은 카운터 앞에만)
		const stools = world.stage.stools.map((id) => ({ id, obj: room.getObjectByName(`stool:${id}`)! }));
		return { room, upper, shopBack, shopRoof, cafe, meetingOnly, stools, rigs, fx, dbg, cam: new CameraRig() };
	}, [world]);
	const bubbles = useRef<BubbleLayer | null>(null);
	const last = useRef<Hud | null>(null);

	useEffect(() => {
		scene.background = new THREE.Color('#1b1622');
		const { room, rigs, fx, dbg } = parts;
		scene.add(room, fx.group, dbg.group);
		for (const r of rigs) scene.add(r.root, r.shadow);
		return () => {
			scene.remove(room, fx.group, dbg.group);
			for (const r of rigs) {
				scene.remove(r.root, r.shadow);
				r.dispose();
			}
		};
	}, [parts, scene]);

	useEffect(() => {
		if (!overlay.current) return;
		const b = new BubbleLayer(overlay.current, world);
		bubbles.current = b;
		return () => {
			b.dispose();
			bubbles.current = null;
		};
	}, [overlay, world]);

	useFrame((_, delta) => {
		if (!paused) sim.advance(delta * speed);
		const t = world.time;
		for (const r of parts.rigs) r.update(t, camera, world.ui.cafe);
		parts.fx.update(t);
		parts.dbg.group.visible = debug;
		if (debug) parts.dbg.update();
		parts.cam.update(camera as THREE.PerspectiveCamera, world, paused ? 0 : delta * speed, t);
		parts.upper.visible = world.focus !== null || world.camera === 'cafe';
		const cam = world.camera;
		parts.cafe.visible = world.ui.cafe;
		parts.meetingOnly.visible = !world.ui.cafe;
		if (world.ui.cafe) for (const s of parts.stools) s.obj.visible = world.outcome.solos.some((id) => world.ch(id).seat?.id === s.id);
		parts.shopBack.visible = cam === 'counter' || cam === 'cafe';
		parts.shopRoof.visible = cam === 'overview' || cam === 'counter' || cam === 'cafe';
		if (curtain.current) {
			const tr = world.ui.transition;
			let a = 0;
			if (tr) {
				const e = t - tr.t0;
				a = e < tr.out ? e / tr.out : e < tr.out + tr.hold ? 1 : 1 - (e - tr.out - tr.hold) / tr.in;
				a = Math.min(1, Math.max(0, a));
				a = a * a * (3 - 2 * a);
			}
			curtain.current.style.opacity = a.toFixed(3);
			curtain.current.style.visibility = a > 0 ? 'visible' : 'hidden';
		}
		bubbles.current?.update(camera, size.width, size.height);

		const h: Hud = {
			phase: world.phase,
			compatVisible: world.ui.compat.visible,
			compatRevealed: world.ui.compat.revealed,
		};
		const p = last.current;
		if (!p || p.phase !== h.phase || p.compatVisible !== h.compatVisible || p.compatRevealed !== h.compatRevealed) {
			last.current = h;
			onHud(h);
		}
	});

	return (
		<>
			<hemisphereLight args={['#fff4e0', '#6b5040', 1.3]} />
			<directionalLight
				position={[-3, 9, -2]}
				intensity={2.0}
				color="#fff1d6"
				castShadow
				shadow-mapSize={[2048, 2048]}
				shadow-camera-left={-7}
				shadow-camera-right={7}
				shadow-camera-top={7}
				shadow-camera-bottom={-7}
				shadow-camera-near={1}
				shadow-camera-far={30}
				shadow-bias={-0.0008}
			/>
			<directionalLight position={[4, 6, 8]} intensity={0.5} color="#ffd9b3" />
		</>
	);
}

/** 결과 발표 뒤 장면이 바뀔 때 화면을 덮는 막 */
const Curtain = forwardRef<HTMLDivElement>(function Curtain(_, ref) {
	return (
		<div
			ref={ref}
			style={{
				position: 'absolute',
				inset: 0,
				pointerEvents: 'none',
				visibility: 'hidden',
				opacity: 0,
				background: 'radial-gradient(circle at 50% 46%, #3a2a24 0%, #1b1622 70%)',
				display: 'flex',
				flexDirection: 'column',
				alignItems: 'center',
				justifyContent: 'center',
				gap: 10,
				color: '#ffe7b0',
			}}
		>
			<div style={{ fontSize: 34 }}>☕</div>
			<div style={{ fontSize: 18, fontWeight: 800, letterSpacing: 0.5 }}>찻자리로 옮겨 갑니다</div>
			<div style={{ fontSize: 12, color: '#c9b9a6' }}>짝이 된 사람은 창가로, 남은 사람은 짜장면 집으로</div>
		</div>
	);
});

const PHASE_LABEL: Record<Phase, string> = {
	entrance: '입장',
	intro: '자기소개',
	compat: '궁합 공개',
	reveal: '매칭 발표',
	move: '자리 이동',
	ending: '엔딩',
	done: '끝',
};
const PHASE_ORDER: Phase[] = ['entrance', 'intro', 'compat', 'reveal', 'move', 'ending'];

function HudView({ hud, sim }: { hud: Hud; sim: Simulation }) {
	const w = sim.world;
	const left = w.script.participants.filter((p) => p.side === 'left');
	const right = w.script.participants.filter((p) => p.side === 'right');
	const step = PHASE_ORDER.indexOf(hud.phase) + 1;
	const short = (name: string) => (name.length >= 3 ? name.slice(1) : name);
	const chip: CSSProperties = {
		position: 'absolute',
		left: 12,
		top: 12,
		padding: '6px 12px',
		borderRadius: 999,
		background: 'rgba(27,22,34,.78)',
		border: '1.5px solid rgba(232,194,122,.6)',
		color: '#ffe7b0',
		fontSize: 13,
		fontWeight: 700,
		letterSpacing: 0.2,
	};
	const { groups, solos } = w.outcome;
	return (
		<div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
			<div style={chip}>{step > 0 ? `${step}단계 · ${PHASE_LABEL[hud.phase]}` : PHASE_LABEL[hud.phase]}</div>
			{hud.compatVisible && (
				<div
					style={{
						position: 'absolute',
						left: 12,
						right: 12,
						top: 52,
						padding: '12px 14px 10px',
						borderRadius: 18,
						background: 'rgba(27,22,34,.86)',
						border: '1.5px solid rgba(232,194,122,.35)',
						color: '#f4e4c6',
						animation: 'tm-in .3s ease-out',
					}}
				>
					<div style={{ fontSize: 14, fontWeight: 800, color: '#ffe7b0', marginBottom: 6 }}>
						사주 궁합표 <span style={{ fontSize: 11, fontWeight: 600, color: '#c9b9a6' }}>· 열마다 1위와 매칭</span>
					</div>
					<table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, textAlign: 'center' }}>
						<thead>
							<tr>
								<th />
								{right.map((f) => (
									<th key={f.id} style={{ fontWeight: 600, color: '#c9b9a6', padding: '2px 0' }}>
										{short(f.name)}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{left.map((m) => (
								<tr key={m.id}>
									<td style={{ textAlign: 'left', color: '#c9b9a6', padding: '3px 0 3px 4px' }}>{short(m.name)}</td>
									{right.map((f) => {
										const idx = w.ui.compat.pairs.findIndex(([a, b]) => a === m.id && b === f.id);
										const shown = idx < hud.compatRevealed;
										// 그 열이 다 공개되면 1위를 표시한다
										const colDone = w.ui.compat.pairs.every(([, b], i) => b !== f.id || i < hud.compatRevealed);
										const top = colDone && w.outcome.matchOf[f.id] === m.id;
										const s = w.score(m.id, f.id);
										const color = top ? '#ff7a9a' : s <= 20 ? '#8b8496' : '#f4e4c6';
										return (
											<td key={f.id} style={{ padding: '3px 0', fontWeight: top ? 800 : 600, color }}>
												{shown ? (
													<span
														style={{
															display: 'inline-block',
															animation: 'tm-pop .35s ease-out',
															padding: '0 6px',
															borderRadius: 8,
															background: top ? 'rgba(255,122,154,.18)' : 'transparent',
														}}
													>
														{s}
														{top ? ' ♥' : ''}
													</span>
												) : (
													<span style={{ opacity: 0.3 }}>?</span>
												)}
											</td>
										);
									})}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
			{hud.phase === 'reveal' && (
				<div style={{ ...chip, left: '50%', top: 56, transform: 'translateX(-50%)', whiteSpace: 'nowrap', borderColor: 'rgba(255,122,154,.7)', color: '#ffd1dc' }}>
					사주 궁합 1위와 매칭!
				</div>
			)}
			{(hud.phase === 'ending' || hud.phase === 'done') && (
				<div
					style={{
						...chip,
						left: 0,
						right: 0,
						top: 'auto',
						bottom: 28,
						margin: '0 auto',
						width: 'fit-content',
						fontSize: 14,
						padding: '8px 16px',
						animation: 'tm-in .4s ease-out',
						whiteSpace: 'nowrap',
					}}
				>
					{groups.length ? `찻자리 ${groups.length}곳` : '매칭 없음'} · {`짜장면 ${solos.length}그릇`}
				</div>
			)}
		</div>
	);
}
