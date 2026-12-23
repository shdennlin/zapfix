<script setup>
defineProps({ title: String });
</script>

<template>
  <section>
    <h2>{{ title }}</h2>
    <button id="go">Go</button>
  </section>
</template>
