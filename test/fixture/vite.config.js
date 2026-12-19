import { svelte } from '@sveltejs/vite-plugin-svelte';
import { pickNotes } from '../../dist/vite/index.js';
export default { plugins: [svelte(), pickNotes()], server: { fs: { allow: ['../..'] } } };
