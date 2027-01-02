<script>
  let { id, title, hint, children } = $props();
</script>

<section class="scenario" {id}>
  <header>
    <h3>{title}</h3>
    <p>{hint}</p>
  </header>
  <div class="stage">{@render children()}</div>
</section>

<style>
  .scenario { display: grid; grid-template-columns: 260px minmax(0, 1fr); gap: 32px; padding: 28px 0; border-top: 1px solid var(--line); }
  h3 { margin: 0 0 4px; font-size: 16px; }
  p { margin: 0; color: var(--soft); font-size: 14px; }
  .stage { min-width: 0; }
  @media (max-width: 760px) { .scenario { grid-template-columns: 1fr; gap: 16px; } }
</style>
