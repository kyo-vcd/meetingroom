import * as THREE from 'three';

/** 툰 셰이딩 3단 그라디언트 */
let gradient: THREE.DataTexture | null = null;
function gradientMap(): THREE.DataTexture {
	if (gradient) return gradient;
	const t = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
	t.minFilter = THREE.NearestFilter;
	t.magFilter = THREE.NearestFilter;
	t.needsUpdate = true;
	gradient = t;
	return t;
}

const toonCache = new Map<string, THREE.MeshToonMaterial>();
/** 같은 색이면 재질을 나눠 쓴다 */
export function toon(color: string, extra: THREE.MeshToonMaterialParameters = {}): THREE.MeshToonMaterial {
	const key = Object.keys(extra).length ? '' : color;
	if (key && toonCache.has(key)) return toonCache.get(key)!;
	const m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...extra });
	if (key) toonCache.set(key, m);
	return m;
}

const basicCache = new Map<string, THREE.MeshBasicMaterial>();
export function flat(color: string): THREE.MeshBasicMaterial {
	if (!basicCache.has(color)) basicCache.set(color, new THREE.MeshBasicMaterial({ color }));
	return basicCache.get(color)!;
}

export const INK = '#3a2a2e';
export const OUTLINE = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

/** 법선 방향으로 밀어낸 뒷면으로 외곽선을 그린다. 원점에서 먼 조각(머리카락 다발 등)에도 고르게 맞는다 */
export const OUTLINE_SHELL = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
OUTLINE_SHELL.onBeforeCompile = (shader) => {
	shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed += normal * 0.0055;');
};

/** 뒷면을 조금 키워 외곽선을 그린다 (인버티드 헐) */
export function outlined(geo: THREE.BufferGeometry, mat: THREE.Material, s = 1.06): THREE.Group {
	const g = new THREE.Group();
	const m = new THREE.Mesh(geo, mat);
	m.castShadow = true;
	m.receiveShadow = true;
	const o = new THREE.Mesh(geo, OUTLINE);
	o.scale.setScalar(s);
	g.add(m, o);
	g.userData.mesh = m;
	return g;
}

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true): THREE.Mesh {
	const m = new THREE.Mesh(geo, mat);
	m.castShadow = shadow;
	m.receiveShadow = true;
	return m;
}

export const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", "WenQuanYi Zen Hei", sans-serif';

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	draw(c.getContext('2d')!, w, h);
	const t = new THREE.CanvasTexture(c);
	t.colorSpace = THREE.SRGBColorSpace;
	t.anisotropy = 4;
	return t;
}

/** 0~1 사이 값을 문자열에서 뽑는다 (화면 장식용, 엔진 무작위와는 따로) */
export function hash01(s: string, salt = 0): number {
	let h = 2166136261 ^ salt;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return ((h >>> 0) % 10000) / 10000;
}
