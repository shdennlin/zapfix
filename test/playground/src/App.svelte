<script>
  import Spacing from './Spacing.svelte';
  import Shapes from './Shapes.svelte';
  import Layers from './Layers.svelte';
  import Live from './Live.svelte';
  let dark = $state(false);
  $effect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  });
</script>

<main>
  <header>
    <div>
      <h1>Zapfix playground</h1>
      <p>Press <kbd>Alt</kbd>+<kbd>P</kbd>, hover something, and compare with the browser's own inspector (<kbd>F12</kbd>).</p>
    </div>
    <button onclick={() => (dark = !dark)}>{dark ? 'Light' : 'Dark'} page</button>
  </header>
  <h2>Spacing</h2>
  <Spacing />
  <h2>Shapes</h2>
  <Shapes />
  <h2>Layers</h2>
  <Layers />
  <h2>Changes</h2>
  <Live />
</main>

<style>
  main { max-width: 960px; margin: 0 auto; padding: 40px 24px 160px; }
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
  h1 { margin: 0 0 4px; font-size: 28px; line-height: 1.2; }
  header p { margin: 0; color: var(--soft); }
  h2 { margin: 56px 0 12px; font-size: 20px; color: var(--accent); }
  kbd { padding: 0 5px; border: 1px solid var(--line); border-radius: 4px; font: 13px ui-monospace, monospace; }
</style>
