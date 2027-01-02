import { svelte } from '@sveltejs/vite-plugin-svelte';

// The picker reads file and line from what Svelte's dev build leaves on the elements, so the published page is one.
process.env.NODE_ENV = 'development';

export default async ({ command, isPreview }) => {
  const plugins = [svelte()];
  // On your machine the page has the real plugin, built in dist/. Published, it has no server: see src/main.js.
  if (command === 'serve' && !isPreview) {
    // By URL, or Vite would look for the file when it only builds, and there may be no dist/ then.
    const { zapfix } = await import(new URL('../dist/vite/index.js', import.meta.url).href);
    plugins.push(zapfix({ dir: process.env.ZAPFIX_DIR })); // the browser test keeps its notes apart
  }
  return {
    base: '/zapfix/',
    define: { __ONLINE__: JSON.stringify(command === 'build') },
    plugins,
    server: { port: 5190, fs: { allow: ['..'] } },
  };
};
