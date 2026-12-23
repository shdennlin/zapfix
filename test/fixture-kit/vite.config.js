import { sveltekit } from '@sveltejs/kit/vite';
import { pickNotes } from '../../dist/vite/index.js';
export default { plugins: [sveltekit(), pickNotes()] };
