<script setup lang="ts">
import type { EventHistoryItem } from '@/shared/api/eventHistoryApi';
import LightboxImage from '@/shared/ui/lightbox-image/LightboxImage.vue';

defineProps<{ item: EventHistoryItem }>();
</script>

<template>
  <section class="space-y-4">
    <h2 class="text-lg font-semibold">Скриншоты</h2>
    <div v-if="item.screenshots?.length" class="grid gap-4 sm:grid-cols-2">
      <figure v-for="(shot, index) in item.screenshots" :key="shot.id" class="min-w-0">
        <LightboxImage
          :src="shot.url"
          :alt="shot.title || `Скриншот ${index + 1}`"
          :title="shot.title || `Скриншот ${index + 1}`"
          button-class="group block w-full overflow-hidden rounded-xl border bg-muted focus-visible:outline-ring"
          img-class="aspect-video w-full object-cover transition-transform motion-safe:group-hover:scale-[1.03]"
        />
        <figcaption v-if="shot.title" class="mt-2 text-sm wrap-anywhere">{{ shot.title }}</figcaption>
      </figure>
    </div>
    <p v-else class="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
      Нет скриншотов.
    </p>
  </section>
</template>
