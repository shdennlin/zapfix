import { svelte } from '@sveltejs/vite-plugin-svelte';

// The picker reads file and line from what Svelte's dev build leaves on the elements, so the published page is one.
process.env.NODE_ENV = 'development';

export default { base: '/zapfix/', plugins: [svelte()], server: { port: 5192, fs: { allow: ['..'] } } };
