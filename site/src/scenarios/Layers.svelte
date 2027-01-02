<script>
  import Scenario from './Scenario.svelte';
  // One menu for each usual way to notice a press outside.
  const ways = ['mousedown', 'pointerdown', 'click'];
  let open = $state(null);
  let dialog;
  const close = (way) => (e) => {
    if (open === way && !e.target.closest?.('.menu-box')) open = null;
  };
</script>

<svelte:window onmousedowncapture={close('mousedown')} onpointerdowncapture={close('pointerdown')} />
<svelte:document onclick={close('click')} />

<Scenario id="menus" title="Menus that close on a press outside" hint="Open one, press the pick button, then pick an item. The menu has to stay open.">
  <div class="menus">
    {#each ways as way}
      <div class="menu-box">
        <button data-testid="menu-{way}" aria-expanded={open === way} onclick={() => (open = open === way ? null : way)}>Closes on {way}</button>
        {#if open === way}
          <ul><li><button data-testid="item-{way}">Rename</button></li><li><button>Duplicate</button></li><li><button>Delete</button></li></ul>
        {/if}
      </div>
    {/each}
  </div>
</Scenario>

<Scenario id="top" title="Dialog and popover" hint="Both are in the browser's top layer. The picker has to work on top of them.">
  <button onclick={() => dialog.showModal()}>Open dialog</button>
  <button popovertarget="tip">Open popover</button>
  <dialog bind:this={dialog}>
    <h4>Cancel the order?</h4>
    <p>You get the money back within five days.</p>
    <button onclick={() => dialog.close()}>Keep the order</button>
  </dialog>
  <div id="tip" popover="auto">Closes by itself on a press outside.</div>
</Scenario>

<Scenario id="scroll" title="Inside a scrolling list" hint="Scroll the list, then pick a row. A pin stays with its row.">
  <ol class="list">{#each Array(20) as _, i}<li>Row {i + 1}</li>{/each}</ol>
</Scenario>

<style>
  .menus { display: flex; flex-wrap: wrap; gap: 12px; min-height: 170px; align-items: flex-start; }
  .menu-box { position: relative; }
  ul { position: absolute; z-index: 9999; top: 100%; left: 0; margin: 4px 0 0; padding: 6px; list-style: none; background: var(--paper); border: 1px solid var(--line); min-width: 160px; }
  ul button { width: 100%; border: 0; text-align: left; }
  dialog { padding: 24px; border: 1px solid var(--line); background: var(--paper); color: var(--ink); }
  h4 { margin: 0 0 8px; font-size: 18px; }
  [popover] { padding: 16px; border: 1px solid var(--line); background: var(--paper); color: var(--ink); }
  .list { height: 150px; overflow: auto; margin: 0; padding: 0; list-style: none; background: var(--paper); border: 1px solid var(--line); }
  .list li { padding: 8px 14px; border-bottom: 1px solid var(--line); }
</style>
