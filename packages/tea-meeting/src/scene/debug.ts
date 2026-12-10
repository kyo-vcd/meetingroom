import * as THREE from 'three';
import type { World } from '../engine/world';

/** 길 그래프와 걷는 길, 시선을 선으로 보여 준다 */
export class DebugLayer {
	readonly group = new THREE.Group();
	private paths = new Map<string, { line: THREE.Line; key: unknown }>();
	private gazes = new Map<string, THREE.Line>();

	constructor(private readonly world: World) {
		this.group.name = 'debug';
		const pts: THREE.Vector3[] = [];
		for (const [, n] of world.stage.nodes) {
			for (const l of n.links) {
				const m = world.stage.nodes.get(l)!;
				pts.push(new THREE.Vector3(n.p.x, 0.03, n.p.z), new THREE.Vector3(m.p.x, 0.03, m.p.z));
			}
		}
		const graph = new THREE.LineSegments(
			new THREE.BufferGeometry().setFromPoints(pts),
			new THREE.LineBasicMaterial({ color: '#4fd1c5', transparent: true, opacity: 0.45, depthTest: false }),
		);
		graph.renderOrder = 20;
		this.group.add(graph);
	}

	update() {
		for (const ch of this.world.chars.values()) {
			const walking = ch.visible && ch.walking && ch.path;
			let v = this.paths.get(ch.id);
			if (walking && (!v || v.key !== ch.path)) {
				if (v) this.group.remove(v.line);
				const f = ch.path!;
				const pts: THREE.Vector3[] = [];
				for (let s = 0; s <= f.length; s += 0.05) {
					const p = f.pointAt(s);
					pts.push(new THREE.Vector3(p.x, 0.05, p.z));
				}
				const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#ffb020', depthTest: false }));
				line.renderOrder = 21;
				this.group.add(line);
				v = { line, key: ch.path };
				this.paths.set(ch.id, v);
			}
			if (v) v.line.visible = !!walking;

			let g = this.gazes.get(ch.id);
			if (!g) {
				g = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#ff5fa2', depthTest: false }));
				g.renderOrder = 22;
				this.group.add(g);
				this.gazes.set(ch.id, g);
			}
			const tgt = ch.gaze;
			let to: { x: number; y: number; z: number } | null = null;
			if (tgt?.kind === 'char') {
				const o = this.world.get(tgt.id);
				if (o?.visible) to = o.headPos();
			} else if (tgt) to = tgt;
			g.visible = ch.visible && !!to;
			if (to && g.visible) {
				const h = ch.headPos();
				const pos = g.geometry.getAttribute('position') as THREE.BufferAttribute;
				pos.setXYZ(0, h.x, h.y, h.z);
				pos.setXYZ(1, to.x, to.y, to.z);
				pos.needsUpdate = true;
			}
		}
	}
}
