import * as THREE from 'three';
import type { World } from '../engine/world';
import { clamp } from '../motion/math';

export const OVERLAY_CSS = `
.tm-bubble{position:absolute;left:0;top:0;transform-origin:50% 100%;max-width:210px;padding:8px 12px;border-radius:16px;
background:#fffdf8;color:#2b1f24;border:2.5px solid #3a2a2e;font-size:13px;line-height:1.35;font-weight:600;
box-shadow:0 3px 0 rgba(58,42,46,.35);white-space:normal;word-break:keep-all;pointer-events:none;will-change:transform,opacity}
.tm-bubble:after{content:"";position:absolute;left:50%;bottom:-9px;width:12px;height:12px;background:#fffdf8;
border-right:2.5px solid #3a2a2e;border-bottom:2.5px solid #3a2a2e;transform:translateX(-50%) rotate(45deg)}
.tm-badge{position:absolute;left:0;top:0;width:22px;height:22px;border-radius:11px;background:#ff6b8b;color:#fff;
border:2px solid #3a2a2e;font-size:13px;font-weight:800;display:flex;align-items:center;justify-content:center;pointer-events:none}
@keyframes tm-in{from{opacity:0;transform:translateY(-8px)}to{opacity:1}}
@keyframes tm-pop{0%{opacity:0;transform:scale(.4)}70%{transform:scale(1.25)}100%{opacity:1;transform:none}}
`;

/** 말풍선처럼 글자가 필요한 것은 HTML로 그린다 (캔버스 위에 겹친다) */
export class BubbleLayer {
	private bubbles = new Map<string, { el: HTMLDivElement; text: string }>();
	private badges = new Map<string, HTMLDivElement>();
	private v = new THREE.Vector3();

	constructor(
		private readonly root: HTMLElement,
		private readonly world: World,
	) {}

	update(camera: THREE.Camera, width: number, height: number) {
		const w = this.world;
		for (const ch of w.chars.values()) {
			const b = ch.visible ? ch.bubble : null;
			let view = this.bubbles.get(ch.id);
			if (!b) {
				if (view) view.el.style.display = 'none';
			} else {
				if (!view) {
					const el = document.createElement('div');
					el.className = 'tm-bubble';
					this.root.appendChild(el);
					view = { el, text: '' };
					this.bubbles.set(ch.id, view);
				}
				if (view.text !== b.text) {
					view.el.textContent = b.text;
					view.text = b.text;
				}
				const h = ch.headPos();
				const p = this.project(camera, h.x, h.y + 0.42, h.z, width, height);
				const elW = view.el.offsetWidth;
				const elH = view.el.offsetHeight;
				const x = clamp(p.x - elW / 2, 8, width - elW - 8);
				const y = p.y - elH - 10;
				// 톡 나타났다 사라진다
				const pop = b.t < 0.22 ? 0.6 + 0.4 * Math.sin((b.t / 0.22) * Math.PI * 0.6) / Math.sin(Math.PI * 0.6) : 1;
				const fade = clamp((b.dur - b.t) / 0.25, 0, 1);
				view.el.style.display = 'block';
				view.el.style.opacity = String(fade);
				view.el.style.transform = `translate(${x}px, ${y}px) scale(${pop * (0.85 + 0.15 * fade)})`;
			}

			const decided = w.phase === 'choose' && w.ui.decided.has(ch.id);
			let badge = this.badges.get(ch.id);
			if (!decided) {
				if (badge) badge.style.display = 'none';
				continue;
			}
			if (!badge) {
				badge = document.createElement('div');
				badge.className = 'tm-badge';
				badge.textContent = '♥';
				this.root.appendChild(badge);
				this.badges.set(ch.id, badge);
			}
			const h = ch.headPos();
			const p = this.project(camera, h.x, h.y + 0.4, h.z, width, height);
			badge.style.display = 'flex';
			badge.style.transform = `translate(${p.x - 11}px, ${p.y - 11}px)`;
		}
	}

	private project(camera: THREE.Camera, x: number, y: number, z: number, width: number, height: number) {
		this.v.set(x, y, z).project(camera);
		return { x: (this.v.x * 0.5 + 0.5) * width, y: (-this.v.y * 0.5 + 0.5) * height };
	}

	dispose() {
		for (const v of this.bubbles.values()) v.el.remove();
		for (const b of this.badges.values()) b.remove();
	}
}
