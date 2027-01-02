<script>
  import Code from './Code.svelte';
  const marketplace = 'https://github.com/shdennlin/zapfix.git';
  const ways = [
    { name: 'With Claude Code', note: 'The last line goes into your app’s project. It adds the package and sets up Vite for you.', text: `/plugin marketplace add ${marketplace}\n/plugin install zapfix@zapfix\n/zapfix:setup` },
    { name: 'With Codex', note: 'Then type $zapfix:setup in a Codex chat in your app’s project.', text: `codex plugin marketplace add ${marketplace}\ncodex plugin add zapfix@zapfix` },
    { name: 'By hand', note: 'Then add zapfix() to the plugins in vite.config.js, from zapfix/vite.', text: 'npm i -D zapfix' },
  ];
</script>

<section id="install">
  <div>
    <h2>Install it in your app</h2>
    <p>You need Vite 5 or later. It works with Svelte, React, Vue and plain JavaScript, and nothing of it ends up in your build.</p>
  </div>
  <div class="ways">
    {#each ways as way}
      <div>
        <h3>{way.name}</h3>
        <Code text={way.text} label="{way.name}: commands" />
        <p>{way.note}</p>
      </div>
    {/each}
  </div>
</section>

<style>
  section { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); gap: 48px; padding: 72px 0 140px; }
  h2 { margin: 0 0 12px; font-size: 32px; line-height: 1.15; }
  h3 { margin: 0 0 8px; font-size: 19px; }
  p { margin: 0; color: var(--soft); }
  .ways { display: grid; gap: 36px; }
  .ways p { margin-top: 8px; font-size: 16px; }
  @media (max-width: 800px) { section { grid-template-columns: 1fr; gap: 24px; padding: 48px 0 140px; } }
</style>
