import { svelte } from '@sveltejs/vite-plugin-svelte';
import { uiPick } from '../../dist/vite/index.js';
export default { plugins: [svelte(), uiPick()], server: { fs: { allow: ['../..'] } } };
