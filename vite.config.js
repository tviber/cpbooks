import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const port = Number(process.env.CPBOOKS_API_PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('CPBOOKS_API_PORT must be a TCP port');
}
const proxy = { '/api/': { target: `http://127.0.0.1:${port}` } };

export default defineConfig({
  plugins: [svelte()],
  server: { proxy },
  preview: { proxy },
});
