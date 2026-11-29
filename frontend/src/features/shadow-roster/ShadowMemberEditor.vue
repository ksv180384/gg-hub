<script setup lang="ts">
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import ModalHeading from '@/shared/ui/modal/ModalHeading.vue';
import { UserRoundPlus, Pencil } from '@lucide/vue';
import { computed, ref, useId, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { gamesApi } from '@/shared/api/gamesApi';
import { guildsApi, type Guild, type GuildRosterMember } from '@/shared/api/guildsApi';
import { shadowRosterApi } from '@/shared/api/shadowRosterApi';
import { tagsApi } from '@/shared/api/tagsApi';
import type { ApiError } from '@/shared/api/errors';
import { Button, Input, Label, MultiSelect, type MultiSelectOption } from '@/shared/ui';

const props = defineProps<{
  guild: Guild;
  member?: GuildRosterMember;
  roster?: GuildRosterMember[];
  readingLayout?: boolean;
}>();
const emit = defineEmits<{ saved: [] }>();
const open = defineModel<boolean>('open', { default: false });
const fieldId = useId();
const name = ref(props.member?.name ?? '');
const classIds = ref<(string | number)[]>(props.member?.game_classes.map(c => c.id) ?? []);
const tagIds = ref<(string | number)[]>(props.member?.tags.map(t => t.id) ?? []);
const classes = ref<MultiSelectOption[]>([]);
const tags = ref<MultiSelectOption[]>([]);
const cap = ref<number>();
const busy = ref(false);
const error = ref('');
const confirmDuplicate = ref(false);
const otherMembers = ref<GuildRosterMember[]>([]);
const matches = computed(() => (props.roster ?? otherMembers.value).filter(
  m => m.character_id !== props.member?.character_id && m.name.trim().toLowerCase() === name.value.trim().toLowerCase(),
));
watch(name, () => {
  confirmDuplicate.value = false;
});

watch(open, async (visible, _, onCleanup) => {
  if (!visible) return;
  name.value = props.member?.name ?? '';
  classIds.value = props.member?.game_classes.map(c => c.id) ?? [];
  tagIds.value = props.member?.tags.map(t => t.id) ?? [];
  confirmDuplicate.value = false;
  otherMembers.value = [];
  error.value = '';
  let active = true;
  onCleanup(() => { active = false; });
  try {
    const [catalog, info, availableTags] = await Promise.all([
      gamesApi.getGameClasses(props.guild.game_id),
      gamesApi.getGame(props.guild.game_id),
      tagsApi.getTags(false, props.guild.id),
    ]);
    if (!active) return;
    classes.value = catalog.map(c => ({ value: c.id, label: c.name_ru || c.name }));
    cap.value = info.max_classes_per_character ?? 1;
    tags.value = availableTags.filter(t => !t.used_by_user_id && (!t.used_by_guild_id || t.used_by_guild_id === props.guild.id))
      .map(t => ({ value: t.id, label: t.name }));
  } catch {
    if (active) error.value = 'Не удалось загрузить справочники классов и тегов.';
  }
});

async function save() {
  if (busy.value || !name.value.trim()) return;
  error.value = '';
  busy.value = true;
  try {
    await shadowRosterApi.save(props.guild.id, {
      name: name.value.trim(),
      game_class_ids: classIds.value.map(Number),
      guild_tag_ids: tagIds.value.map(Number),
      allow_duplicate: confirmDuplicate.value,
    }, props.member?.character_id);
    open.value = false;
    emit('saved');
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось сохранить карточку.';
    if ((e as ApiError).errors?.allow_duplicate) {
      confirmDuplicate.value = true;
      if (!props.roster) {
        try {
          otherMembers.value = (await guildsApi.getGuildRoster(props.guild.id)).members;
        } catch {
          error.value += ' Не удалось загрузить список совпадений.';
        }
      }
    }
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <ResponsiveModal v-model:open="open" size="medium" :dismissible="!busy" :class="readingLayout && 'reading-theme'">
    <template #trigger>
      <Button :variant="member ? 'outline' : 'default'" :class="readingLayout && 'h-11 rounded-lg px-3 sm:px-4'">
        <component :is="member ? Pencil : UserRoundPlus" aria-hidden="true" />
        {{ member ? 'Редактировать персонажа' : 'Добавить персонажа' }}
      </Button>
    </template>

    <ModalHeading
      :title="member ? 'Редактировать персонажа' : 'Добавить персонажа'"
      description="Теневой персонаж — участник гильдии без аккаунта на сайте."
      :busy="busy"
    >
      <template #icon>
        <UserRoundPlus class="size-5" aria-hidden="true" />
      </template>
    </ModalHeading>

    <form class="mt-5 space-y-5" @submit.prevent="save">
      <p class="rounded-xl border border-primary/15 bg-primary/5 px-4 py-3 text-sm leading-relaxed">
        Ведите посещения, ДКП и выдачи из банка до регистрации игрока.
        Когда он привяжет персонажа по ссылке, доступная история перейдёт в его карточку.
      </p>
      <div class="space-y-2">
        <Label :for="fieldId + '-name'">Ник персонажа</Label>
        <Input
          :id="fieldId + '-name'"
          v-model="name"
          placeholder="Ник в игре"
          maxlength="255"
          autocomplete="off"
          class="h-10"
          required
          :disabled="busy"
        />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="min-w-0 space-y-2">
          <Label :for="fieldId + '-classes'">Классы</Label>
          <MultiSelect
            v-model="classIds"
            :trigger-id="fieldId + '-classes'"
            :options="classes"
            :content-class="readingLayout ? 'reading-theme' : undefined"
            :max-selected="cap"
            placeholder="Выберите классы"
            trigger-class="h-10 w-full"
            :disabled="busy"
          />
        </div>
        <div class="min-w-0 space-y-2">
          <Label :for="fieldId + '-tags'">Теги гильдии</Label>
          <MultiSelect
            v-model="tagIds"
            :trigger-id="fieldId + '-tags'"
            :options="tags"
            :content-class="readingLayout ? 'reading-theme' : undefined"
            placeholder="Выберите теги"
            trigger-class="h-10 w-full"
            :disabled="busy"
          />
        </div>
      </div>
      <div v-if="matches.length" class="space-y-1 rounded-lg bg-muted p-3 text-sm">
        <p class="font-medium">Участники с таким ником</p>
        <RouterLink
          v-for="match in matches"
          :key="match.character_id"
          class="block text-primary underline"
          :to="{ name: 'guild-roster-member', params: { id: guild.id, characterId: match.character_id } }"
        >
          Открыть карточку {{ match.name }} · ID {{ match.member_id }}
        </RouterLink>
      </div>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <footer class="flex flex-wrap justify-end gap-2 border-t pt-4">
        <Button variant="outline" :disabled="busy" @click="open = false">Отмена</Button>
        <Button type="submit" :disabled="busy || !name.trim()">
          {{ confirmDuplicate ? 'Добавить отдельную карточку' : member ? 'Сохранить' : 'Добавить в состав' }}
        </Button>
      </footer>
    </form>
  </ResponsiveModal>
</template>
