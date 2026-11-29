<script setup lang="ts">
import { inject, watch } from 'vue';
import { GamesCatalogPage } from '@/widgets/games-catalog';
import { applyPageSeo } from '@/shared/lib/usePageSeo';
import { buildGamesCatalogSeo } from '@/seo/publicPageSeo';
import { useSsrPageDataStore } from '@/stores/ssrPageData';
import { getMainSiteOrigin, mainSiteOriginSsrKey } from '@/shared/lib/mainSiteOriginSsr';

const mainSiteOriginFromSsr = inject(mainSiteOriginSsrKey, undefined as string | undefined);
const siteOrigin = getMainSiteOrigin(mainSiteOriginFromSsr);

const pageData = useSsrPageDataStore();
if (typeof window !== 'undefined') {
  watch(() => pageData.gamesCatalog, (games, _, onCleanup) => {
    onCleanup(applyPageSeo(buildGamesCatalogSeo(games ?? [], siteOrigin)));
  }, { immediate: true });
}
</script>

<template>
  <GamesCatalogPage />
</template>
