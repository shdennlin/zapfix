import { sveltekit } from '@sveltejs/kit/vite';
import { uiPick } from '../../dist/vite/index.js';
export default { plugins: [sveltekit(), uiPick()] };
