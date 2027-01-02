<script>
  import Scenario from './Scenario.svelte';
  const rows = [['Lamp', 2, '€48'], ['Desk', 1, '€210'], ['Chair', 4, '€320']];
</script>

<Scenario id="scaled" title="Scaled with a transform" hint="Shown at 1.5 times its size: the colours follow, the card gives the CSS values.">
  <div class="room"><div class="scaled" data-testid="scaled">scale(1.5)</div></div>
</Scenario>

<Scenario id="inline" title="Text that wraps" hint="The marked words take more than one line, so they get a plain box without colours.">
  <p class="narrow">Please read <mark data-testid="inline-wrap">the terms of delivery and the return policy</mark> before you order.</p>
</Scenario>

<Scenario id="table" title="Table and icon" hint="Pick a cell, a row, or the icon's path. Arrow keys walk between them.">
  <table>
    <thead><tr><th>Item</th><th>Count</th><th>Total</th></tr></thead>
    <tbody>{#each rows as [name, count, total]}<tr><td>{name}</td><td>{count}</td><td>{total}</td></tr>{/each}</tbody>
  </table>
  <svg width="40" height="40" viewBox="0 0 24 24" role="img" aria-label="Parcel"><path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10" fill="none" stroke="currentColor" stroke-width="1.6" /></svg>
</Scenario>

<style>
  .room { height: 110px; }
  .scaled { display: inline-block; margin: 8px; padding: 12px; border: 4px solid var(--accent); background: var(--paper); transform: scale(1.5); transform-origin: 0 0; }
  .narrow { width: 230px; margin: 0; }
  mark { padding: 2px 6px; }
  table { border-collapse: collapse; margin-bottom: 16px; }
  th, td { padding: 8px 20px 8px 0; border-bottom: 1px solid var(--line); text-align: left; }
</style>
