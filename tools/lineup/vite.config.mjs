// 캐릭터 8명을 한 줄로 세워 보는 페이지: node_modules/.bin/vite --config tools/lineup/vite.config.mjs
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
const here = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../..', import.meta.url));
export default defineConfig({
	root: here,
	server: { port: 5190, strictPort: true, fs: { allow: [repo] } },
});
