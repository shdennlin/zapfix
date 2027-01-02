<script>
  import Scenario from './Scenario.svelte';
  let count = $state(1);
  let shown = $state(true);
</script>

<Scenario id="live" title="The page changes under a note" hint="Write a note on the cart, then change or remove it. The note is kept, and listed while its element is gone.">
  <div class="tools">
    <button onclick={() => count++}>Add an item</button>
    <button onclick={() => (shown = !shown)}>{shown ? 'Remove' : 'Bring back'} the cart</button>
  </div>
  {#if shown}<div class="cart" data-testid="cart">Cart: {count} {count === 1 ? 'item' : 'items'}</div>{/if}
</Scenario>

<style>
  .tools { display: flex; gap: 8px; margin-bottom: 16px; }
  .cart { padding: 16px; background: var(--paper); border: 1px solid var(--line); }
</style>
