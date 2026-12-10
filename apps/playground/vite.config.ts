import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// GitHub Pages는 /저장소이름/ 아래에 올라가므로 배포할 때만 BASE_PATH로 바꾼다
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

export default defineConfig({
	base: env.BASE_PATH ?? '/',
	plugins: [react()],
	server: { host: true, port: 5180 },
	preview: { port: 5180 },
});
