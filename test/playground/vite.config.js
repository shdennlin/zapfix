import { svelte } from '@sveltejs/vite-plugin-svelte';
import { zapfix } from '../../dist/vite/index.js';
export default { plugins: [svelte(), zapfix()], server: { port: 5190, fs: { allow: ['../..'] } } };
