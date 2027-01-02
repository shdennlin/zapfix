<script>
  import { received } from './received.svelte.js';
  import Code from './Code.svelte';
  const online = __ONLINE__;
  let section;
  $effect(() => {
    if (received.batch > 0) section.scrollIntoView({ block: 'start' });
  });
</script>

<section bind:this={section} id="received" aria-labelledby="received-title">
  <div>
    <h2 id="received-title">What your AI gets</h2>
    <p>
      In your own project, Send writes this to <code>.zapfix/batches/{received.batch || 1}/notes.md</code>.
      In Claude Code, <code>/zapfix:pick</code> then plans the changes and <code>/zapfix:pick fix</code> makes them.
    </p>
  </div>
  <div aria-live="polite">
    {#if received.batch > 0}
      <Code text={received.markdown} label="The notes as your AI reads them" />
    {:else if !online}
      <p class="empty">This page runs on your machine, so Send writes the notes to <code>site/.zapfix/batches/</code>, as it would in your project.</p>
    {:else}
      <p class="empty">Nothing sent yet. Pick something on the dashboard, write what should change, and press Send.</p>
    {/if}
  </div>
</section>

<style>
  section { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); gap: 48px; align-items: start; padding: 72px 0; scroll-margin-top: 0; }
  h2 { margin: 0 0 12px; font-size: 32px; line-height: 1.15; }
  p { margin: 0; color: var(--soft); max-width: 60ch; }
  code { color: var(--ink); font: 0.85em ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
  .empty { padding: 32px; border: 2px dashed var(--line); border-radius: 8px; }
  @media (max-width: 800px) { section { grid-template-columns: 1fr; gap: 24px; padding: 48px 0; } }
</style>
