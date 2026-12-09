<script setup lang="ts">
import AuthPageLayout from './AuthPageLayout.vue';

defineProps<{
  title: string;
  subtitle: string;
  animateCampfire?: boolean;
}>();

const emit = defineEmits<{
  submit: [event: Event];
}>();
</script>

<template>
  <AuthPageLayout
    :title="title"
    :subtitle="subtitle"
    :animate-campfire="animateCampfire"
  >
    <form class="auth-form" aria-labelledby="auth-title" @submit="emit('submit', $event)">
      <slot />
    </form>
    <div v-if="$slots.footer" class="auth-footer">
      <slot name="footer" />
    </div>
  </AuthPageLayout>
</template>

<style scoped>
.auth-form,
.auth-form :deep(.auth-field) {
  display: grid;
  gap: 1rem;
}

.auth-form :deep(.auth-field) {
  gap: 0.45rem;
}

.auth-form :deep(.auth-field input) {
  height: 2.75rem;
}

.auth-form :deep(.auth-submit) {
  min-height: 2.75rem;
  border-color: #d5b47c;
  background: #efd29d;
  color: #291f13;
}

.auth-form :deep(.auth-submit:hover) {
  background: #ffe4af;
}

.auth-form :deep(.auth-divider) {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  color: var(--muted-foreground);
  font-size: 0.8rem;
}

.auth-form :deep(.auth-divider::before),
.auth-form :deep(.auth-divider::after) {
  flex: 1;
  height: 1px;
  background: var(--border);
  content: '';
}

.auth-footer {
  margin-top: 1.25rem;
  color: var(--muted-foreground);
  font-size: 0.875rem;
  text-align: center;
}

.auth-form :deep(.auth-link),
.auth-footer :deep(a) {
  color: var(--foreground);
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
</style>
