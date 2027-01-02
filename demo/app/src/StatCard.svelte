<script>
  let { label, value, change } = $props();
</script>

<section class="card">
  <h2>{label}</h2>
  <p class="value">{value}</p>
  <p class="change">{change}</p>
</section>

<style>
  .card { padding: 18px 20px; background: #fff; border: 1px solid #e3e6eb; border-radius: 12px; }
  h2 { margin: 0 0 8px; font-size: 14px; font-weight: 500; color: #5b6475; }
  .value { margin: 0 0 8px; font-size: 32px; font-weight: 700; line-height: 1.2; }
  .change { margin: 0; font-size: 13px; color: #16804f; }
</style>
