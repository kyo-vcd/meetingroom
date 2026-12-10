/* tools/sprites/cut_sua.py 가 만든 파일. 손으로 고치지 않는다 */
import type { SpriteSheet } from '../sprite2d';

export const SHEET: SpriteSheet = {
	width: 1192,
	height: 1320,
	feet: 1295,
	top: 5,
	parts: {
		leg0: { url: new URL('../../assets/characters/sua2d/leg0.webp', import.meta.url).href, x: 448, y: 925, w: 152, h: 371, pivot: [548, 935] },
		leg1: { url: new URL('../../assets/characters/sua2d/leg1.webp', import.meta.url).href, x: 600, y: 925, w: 157, h: 371, pivot: [652, 935] },
		torso: { url: new URL('../../assets/characters/sua2d/torso.webp', import.meta.url).href, x: 397, y: 614, w: 376, h: 357, pivot: [600, 940] },
		arm0: { url: new URL('../../assets/characters/sua2d/arm0.webp', import.meta.url).href, x: 344, y: 656, w: 138, h: 317, pivot: [466, 682] },
		arm1: { url: new URL('../../assets/characters/sua2d/arm1.webp', import.meta.url).href, x: 722, y: 651, w: 138, h: 322, pivot: [737, 682] },
		head: { url: new URL('../../assets/characters/sua2d/head.webp', import.meta.url).href, x: 189, y: 5, w: 726, h: 720, pivot: [605, 612] },
		blink0: { url: new URL('../../assets/characters/sua2d/blink0.webp', import.meta.url).href, x: 430, y: 390, w: 142, h: 126 },
		blink1: { url: new URL('../../assets/characters/sua2d/blink1.webp', import.meta.url).href, x: 650, y: 398, w: 148, h: 118 },
		mouthClosed: { url: new URL('../../assets/characters/sua2d/mouthClosed.webp', import.meta.url).href, x: 560, y: 508, w: 96, h: 80 },
		mouthSad: { url: new URL('../../assets/characters/sua2d/mouthSad.webp', import.meta.url).href, x: 560, y: 508, w: 96, h: 80 },
		mouthO: { url: new URL('../../assets/characters/sua2d/mouthO.webp', import.meta.url).href, x: 560, y: 508, w: 96, h: 80 },
	},
};
