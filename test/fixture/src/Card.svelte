<script>
  let { title } = $props();
</script>
<section class="card" data-testid="card">
  <h2>{title}</h2>
  <button class="go" onpointerdown={() => (window.__pointerdown = true)}>Go</button>
</section>
