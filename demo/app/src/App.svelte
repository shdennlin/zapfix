<script>
  import StatCard from './StatCard.svelte';
</script>

<nav><b>Acme</b><a href="#overview">Overview</a><a href="#reports">Reports</a><a href="#settings">Settings</a></nav>
<main>
  <h1>Team dashboard</h1>
  <div class="grid">
    <StatCard label="Open tickets" value="128" change="+12 this week" />
    <StatCard label="Resolved" value="342" change="+48 this week" />
    <StatCard label="Median reply" value="2.4 h" change="-0.3 h" />
  </div>
</main>

<style>
  :global(body) { margin: 0; background: #f4f5f7; color: #1b2130; font: 15px/1.5 system-ui, sans-serif; }
  nav { display: flex; gap: 22px; padding: 14px 32px; background: #fff; border-bottom: 1px solid #e3e6eb; }
  a { color: #5b6475; text-decoration: none; }
  main { padding: 28px 32px; }
  h1 { margin: 0 0 56px; font-size: 28px; line-height: 1.25; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 48px; }
</style>
