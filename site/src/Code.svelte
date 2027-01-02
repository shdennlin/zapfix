<script>
  let { text, label } = $props();
  let state = $state('Copy');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      state = 'Copied';
    } catch {
      state = 'Select the text to copy it';
    }
    setTimeout(() => (state = 'Copy'), 2000);
  }
</script>

<div class="code">
  <pre aria-label={label}>{text}</pre>
  <button onclick={copy} aria-live="polite">{state}</button>
</div>

<style>
  .code { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 8px; padding: 12px 12px 12px 16px; background: var(--mist); border-radius: 8px; }
  pre { margin: 0; padding: 4px 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 14px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  button { padding: 4px 12px; border: 0; border-radius: 6px; background: var(--accent); color: #fff; font-size: 15px; cursor: pointer; }
</style>
