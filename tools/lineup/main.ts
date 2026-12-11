import * as THREE from 'three';
import { ChibiRig } from '../../packages/tea-meeting/src/scene/chibi';
import { Character } from '../../packages/tea-meeting/src/engine/character';
import { Rng } from '../../packages/tea-meeting/src/engine/rng';
import { PRESET_PARTICIPANTS } from '../../packages/tea-meeting/src/presets';

// 주소 옵션: ?w=1600&h=320&face=1(얼굴 가까이)&yaw=150(돌려 보기)&expr=happy&look=sua(모두 같은 생김새)&t=0.3

const q = new URLSearchParams(location.search);
const W = Number(q.get('w') ?? 1200), H = Number(q.get('h') ?? 520);
const close = q.get('face') === '1';
const expr = q.get('expr') ?? 'neutral';
const yawDeg = Number(q.get('yaw') ?? 0);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(2);
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#f3e6d6');
scene.add(new THREE.HemisphereLight('#fff4e0', '#6b5040', 1.3));
const d = new THREE.DirectionalLight('#fff1d6', 2.0); d.position.set(-3, 9, 6); scene.add(d);
const d2 = new THREE.DirectionalLight('#ffd9b3', 0.5); d2.position.set(4, 6, 8); scene.add(d2);
const cam = new THREE.PerspectiveCamera(close ? 18 : 22, W / H, 0.1, 50);
const n = PRESET_PARTICIPANTS.length;
const gap = 0.75;
const rigs: any[] = [];
PRESET_PARTICIPANTS.forEach((p: any, i: number) => {
  const ch = new Character({ id: p.id, name: p.name, look: q.get('look') ?? p.look, personality: p.personality, rng: new Rng(i + 1) });
  ch.pos = { x: (i - (n - 1) / 2) * gap, z: 0 };
  ch.yaw = (yawDeg * Math.PI) / 180;
  ch.expression = expr as any;
  const rig = new ChibiRig(ch);
  scene.add(rig.root, rig.shadow);
  rigs.push(rig);
});
const y = close ? 0.72 : 0.5;
const dist = close ? 4.2 : 7;
cam.position.set(0, y + (close ? 0.6 : 1.2), dist);
cam.lookAt(0, y, 0);
const t = Number(q.get('t') ?? 0.3);
function frame() { for (const r of rigs) r.update(t, cam, true); renderer.render(scene, cam); }
setTimeout(() => { frame(); (window as any).__ready = true; }, 1500);
frame();
