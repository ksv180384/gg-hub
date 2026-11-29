<template>
  <section class="journal-feed">
    <slot />
  </section>
</template>

<style scoped>
.journal-feed {
  display: grid;
  width: min(100%, 65rem);
  margin-inline: auto;
  gap: 1.75rem;
  padding: clamp(1rem, 3vw, 2.75rem) clamp(0.75rem, 2.5vw, 2rem);
}
</style>
