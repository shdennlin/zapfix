import { sveltekit } from '@sveltejs/kit/vite';
import { zapfix } from '../../dist/vite/index.js';
export default { plugins: [sveltekit(), zapfix()] };
