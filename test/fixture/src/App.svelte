<script>
  import Card from './Card.svelte';
</script>
<main>
  <h1 id="title">Fixture page</h1>
  <Card title="First card" />
</main>
<dialog id="dlg"><p class="in-dialog">Inside the dialog</p><button class="close">Close</button></dialog>
<div id="pop" popover="manual" style="inset: auto 0 0 auto; margin: 0; width: 260px; height: 140px; background: #fee; color: #000;">A popover</div>
<div id="menu" popover="auto" style="inset: auto 0 0 auto; margin: 0; width: 260px; height: 140px; background: #eef; color: #000;">A menu that closes by itself</div>
<div style="height: 3000px"></div>
<div class="cover" style="position: fixed; top: 0; left: 0; right: 0; height: 400px; z-index: 9999; pointer-events: none; background: rgba(255,0,0,.08);"></div>
