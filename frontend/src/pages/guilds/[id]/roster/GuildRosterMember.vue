<script setup lang="ts">
import ResponsiveModal from '@/shared/ui/modal/ResponsiveModal.vue';
import { DialogTitle } from 'radix-vue';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Archive, ArrowLeft, ArrowUpRight, Coins, History, Pencil, Shield, SlidersHorizontal, UserMinus, X } from '@lucide/vue';
import { Avatar, Badge, Button, Card, Input, Label, Select, Skeleton } from '@/shared/ui';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import GuildIdentityLink from '@/entities/guild/GuildIdentityLink.vue';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import MemberBankGrants from './MemberBankGrants.vue';
import RosterMemberTags from './RosterMemberTags.vue';
import TagAddCombobox from '@/shared/ui/tag-add-combobox/TagAddCombobox.vue';
import type { SelectOption } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import { CharacterClassBadge } from '@/entities/character';
import { guildsApi, type Guild, type GuildRosterMember, type GuildRole } from '@/shared/api/guildsApi';
import { tagsApi, type Tag } from '@/shared/api/tagsApi';
import { guildBankApi } from '@/shared/api/guildBankApi';
import { guildDkpApi } from '@/shared/api/guildDkpApi';
import {
  DKP_COEFFICIENT_MAX,
  DKP_REASON_MAX_LENGTH,
  isValidDkpAdjustReason,
  isValidDkpCoefficient,
} from '@/shared/lib/dkpValidation';
import NotFoundPage from '@/pages/not-found/index.vue';
import ShadowMemberEditor from '@/features/shadow-roster/ShadowMemberEditor.vue';
import ShadowMemberNickname from '@/features/shadow-roster/ShadowMemberNickname.vue';
import ShadowClaimLink from '@/features/shadow-roster/ShadowClaimLink.vue';
import { shadowRosterApi } from '@/shared/api/shadowRosterApi';

const props = defineProps<{ guildId: number; characterId: number }>();
const router = useRouter();
let active = true;
onBeforeUnmount(() => { active = false; });

const guild = ref<Guild | null>(null);
const member = ref<GuildRosterMember | null>(null);
const canExclude = ref(false);
const canChangeRole = ref(false);
const canEditGuildTags = ref(false);
const canCreateGuildTag = ref(false);
const canDeleteGuildTag = ref(false);
const guildRoles = ref<GuildRole[]>([]);
const selectedRoleId = ref<string>('');
const changingRole = ref(false);
const roleError = ref<string | null>(null);
const loading = ref(true);
const error = ref<string | null>(null);
/** Нет доступа к карточке участника (403 / 404 middleware): показываем UI «не найдено», URL не меняем. */
const rosterAccessForbiddenRedirect = ref(false);
const excludeDialogOpen = ref(false);
const excluding = ref(false);
const excludeError = ref<string | null>(null);

const allTags = ref<Tag[]>([]);
const guildSelectedTagIds = ref<number[]>([]);
const tagsSaving = ref(false);
const tagsError = ref<string | null>(null);
const tagComboInputId = computed(
  () => `guild-roster-tags-${props.guildId}-${props.characterId}`
);

const editingTags = ref(false);

const dkpEnabled = ref(false);
const canManageDkp = ref(false);
const shadowPermissions = ref<string[]>([]);
const archiveOpen = ref(false);
const archiving = ref(false);
const archiveError = ref('');

async function archiveShadow() {
  archiving.value = true;
  archiveError.value = '';
  try {
    await shadowRosterApi.archive(props.guildId, props.characterId);
    archiveOpen.value = false;
    backToRoster();
  } catch (e) {
    archiveError.value = e instanceof Error ? e.message : 'Не удалось архивировать карточку.';
  } finally {
    archiving.value = false;
  }
}
const dkpBalance = ref<number | null>(null);
const ledgerAvailable = ref(false);
const balanceUserId = ref<number | null>(null);
const memberLedgerLink = computed(() => {
  const profile = member.value;
  if (!profile || !dkpEnabled.value || !ledgerAvailable.value) return null;

  const id = profile.is_shadow ? profile.character_id : profile.user_id ?? balanceUserId.value;
  if (id == null) return null;
  const key = profile.is_shadow ? 'shadow_character_id' : 'user_id';
  return {
    name: 'guild-bank-dkp-history',
    params: { id: props.guildId },
    query: { [key]: id, member_name: profile.name },
  };
});

const dkpBalanceLoading = ref(false);
const dkpBalanceError = ref<string | null>(null);
const dkpAdjustDialogOpen = ref(false);
const dkpAdjustAmount = ref('');
const dkpAdjustReason = ref('');
const dkpAdjustSaving = ref(false);
const dkpAdjustError = ref<string | null>(null);
const canManageDkpCoefficient = ref(false);
const dkpCoefficientDialogOpen = ref(false);
const dkpCoefficientValue = ref('1');
const dkpCoefficientSaving = ref(false);
const dkpCoefficientError = ref<string | null>(null);

const GUILD_ROLE_SLUG_LEADER = 'leader';

const isGuildLeaderCharacter = computed(
  () =>
    guild.value?.leader_character_id != null &&
    Number(guild.value.leader_character_id) === props.characterId
);

/** Роль из справочника со слагом leader — не назначается через смену роли участника. */
const hasMemberLeaderRoleSlug = computed(
  () => member.value?.guild_role?.slug === GUILD_ROLE_SLUG_LEADER
);

function selectedTags(ids: number[]) {
  return ids.flatMap(id => {
    const tag = allTags.value.find(item => item.id === id) ?? member.value?.tags.find(item => item.id === id);
    return tag ? [tag] : [];
  });
}

const displayedTags = computed(() => ({
  tags: selectedTags(guildSelectedTagIds.value),
  personal_tags: member.value?.personal_tags ?? [],
}));
const canEditRole = computed(() => canChangeRole.value && roleOptions.value.length > 0);
const canEditShadow = computed(() => member.value?.is_shadow && shadowPermissions.value.includes('manage-shadow-members'));
const canLinkShadow = computed(() => member.value?.is_shadow && shadowPermissions.value.includes('link-shadow-members'));

const roleOptions = computed<SelectOption[]>(() =>
  guildRoles.value
    .filter((r) => r.slug !== GUILD_ROLE_SLUG_LEADER)
    .map((r) => ({ value: String(r.id), label: r.name }))
);

function avatarFallback(name: string): string {
  if (!name?.trim()) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function backToRoster() {
  if (!active) return;
  router.push({
    name: 'guild-roster',
    params: { id: String(props.guildId) },
  });
}

function applyMemberGuildTags(m: GuildRosterMember) {
  guildSelectedTagIds.value = m.tags.map((t) => t.id);
}

/** Только теги этой гильдии (для комбобокса «Добавить тег гильдии»). */
function filterGuildTagsOnly(list: Tag[], gid: number): Tag[] {
  return list
    .filter((t) => t.used_by_guild_id != null && Number(t.used_by_guild_id) === gid)
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

async function loadDkp() {
  dkpBalanceLoading.value = true;
  dkpBalanceError.value = null;
  try {
    const context = await guildBankApi.getPageContext(props.guildId);
    dkpEnabled.value = context.dkp_enabled ?? false;
    ledgerAvailable.value = context.dkp_ledger_available ?? dkpEnabled.value;
    canManageDkp.value = context.my_permission_slugs?.includes('peredavat-predmety-polzovateliam') ?? false;
    if (dkpEnabled.value) {
      const balance = await guildDkpApi.getMemberBalance(props.guildId, props.characterId);
      balanceUserId.value = balance.user_id;
      dkpBalance.value = balance.balance;
    }
  } catch (cause) {
    dkpBalance.value = null;
    dkpBalanceError.value = cause instanceof Error ? cause.message : 'Не удалось загрузить баланс ДКП.';
  } finally {
    dkpBalanceLoading.value = false;
  }
}

async function loadData() {
  if (![props.guildId, props.characterId].every(id => Number.isSafeInteger(id) && id > 0)) {
    rosterAccessForbiddenRedirect.value = true;
    loading.value = false;
    return;
  }
  shadowPermissions.value = [];
  archiveOpen.value = false;
  rosterAccessForbiddenRedirect.value = false;
  loading.value = true;
  error.value = null;
  try {
    const [guildData, rosterMemberRes] = await Promise.all([
      guildsApi.getGuild(props.guildId),
      guildsApi.getGuildRosterMember(props.guildId, props.characterId),
    ]);
    if (!active) return;
    if (!rosterMemberRes.data.character_id) {
      rosterAccessForbiddenRedirect.value = true;
      return;
    }
    if (rosterMemberRes.data.character_id !== props.characterId) {
      await router.replace({
        name: 'guild-roster-member',
        params: { id: props.guildId, characterId: rosterMemberRes.data.character_id },
      });
      return;
    }
    guild.value = guildData;
    member.value = rosterMemberRes.data;
    shadowPermissions.value = rosterMemberRes.my_permission_slugs;
    dkpEnabled.value = guildData.dkp_enabled ?? false;
    const [tagsList, rolesResult] = await Promise.all([
      rosterMemberRes.can_edit_guild_tags ? tagsApi.getTags(false, props.guildId) : [],
      rosterMemberRes.can_change_role ? guildsApi.getGuildRoles(props.guildId) : null,
    ]);
    allTags.value = filterGuildTagsOnly(tagsList, props.guildId);
    applyMemberGuildTags(rosterMemberRes.data);
    canExclude.value = rosterMemberRes.can_exclude;
    canChangeRole.value = rosterMemberRes.can_change_role;
    canEditGuildTags.value = rosterMemberRes.can_edit_guild_tags;
    canCreateGuildTag.value = rosterMemberRes.can_create_guild_tag;
    canDeleteGuildTag.value = rosterMemberRes.can_delete_guild_tag;
    canManageDkpCoefficient.value = rosterMemberRes.can_manage_dkp_coefficient;
    guildRoles.value = rolesResult?.roles ?? [];
    const role = rosterMemberRes.data.guild_role;
    selectedRoleId.value = role && role.slug !== GUILD_ROLE_SLUG_LEADER ? String(role.id) : '';

    if (active) void loadDkp();
  } catch (e: unknown) {
    const err = e as Error & { status?: number };
    const msg = err.message ?? '';
    /** 404 от домена: участник не в этом составе; от middleware — закрытый ресурс (не в гильдии и т.п.). */
    const rosterMemberNotInGuild404 =
      err.status === 404 && /участник не найден/i.test(msg);

    if (err.status === 403 || (err.status === 404 && !rosterMemberNotInGuild404)) {
      rosterAccessForbiddenRedirect.value = true;
      guild.value = null;
      member.value = null;
    } else if (rosterMemberNotInGuild404) {
      error.value = 'Участник не найден в составе гильдии.';
      member.value = null;
    } else {
      error.value = err instanceof Error ? err.message : 'Ошибка загрузки';
      member.value = null;
    }
  } finally {
    loading.value = false;
  }
}

function openDkpAdjustDialog() {
  if (!canManageDkp.value) return;
  dkpAdjustError.value = null;
  dkpAdjustAmount.value = '';
  dkpAdjustReason.value = '';
  dkpAdjustDialogOpen.value = true;
}

function closeDkpAdjustDialog() {
  if (dkpAdjustSaving.value) return;
  dkpAdjustDialogOpen.value = false;
  dkpAdjustError.value = null;
}

function openDkpCoefficientDialog() {
  if (!canManageDkpCoefficient.value || !member.value) return;
  dkpCoefficientError.value = null;
  dkpCoefficientValue.value = String(member.value.dkp_coefficient ?? 1);
  dkpCoefficientDialogOpen.value = true;
}

function closeDkpCoefficientDialog() {
  if (dkpCoefficientSaving.value) return;
  dkpCoefficientDialogOpen.value = false;
  dkpCoefficientError.value = null;
}

async function submitDkpCoefficient() {
  if (!props.guildId || !props.characterId || !member.value || dkpCoefficientSaving.value) return;
  dkpCoefficientError.value = null;
  const value = Number(dkpCoefficientValue.value.trim());
  if (!dkpCoefficientValue.value.trim() || !isValidDkpCoefficient(value)) {
    dkpCoefficientError.value = `Укажите коэффициент от 0 до ${DKP_COEFFICIENT_MAX}.`;
    return;
  }
  dkpCoefficientSaving.value = true;
  try {
    const updated = await guildsApi.updateGuildMemberDkpCoefficient(
      props.guildId,
      props.characterId,
      value
    );
    member.value = { ...member.value, dkp_coefficient: updated.dkp_coefficient ?? value };
    dkpCoefficientDialogOpen.value = false;
  } catch (e: unknown) {
    dkpCoefficientError.value =
      e instanceof Error ? e.message : 'Не удалось сохранить коэффициент ДКП.';
  } finally {
    dkpCoefficientSaving.value = false;
  }
}

async function submitDkpAdjust(direction: 'credit' | 'debit') {
  if (!props.guildId || !props.characterId || dkpAdjustSaving.value) return;
  dkpAdjustError.value = null;
  const rawAmount = Number(dkpAdjustAmount.value.trim());
  if (!Number.isFinite(rawAmount) || rawAmount <= 0 || !Number.isInteger(rawAmount)) {
    dkpAdjustError.value = 'Укажите целое положительное количество очков ДКП.';
    return;
  }
  const amount = direction === 'credit' ? rawAmount : -rawAmount;
  const reason = dkpAdjustReason.value.trim();
  if (!isValidDkpAdjustReason(reason)) {
    dkpAdjustError.value = `Комментарий не должен превышать ${DKP_REASON_MAX_LENGTH} символов.`;
    return;
  }
  dkpAdjustSaving.value = true;
  try {
    await guildDkpApi.adjustMemberBalance(props.guildId, props.characterId, {
      amount,
      reason: reason || null,
    });
    dkpAdjustAmount.value = '';
    dkpAdjustReason.value = '';
    dkpAdjustDialogOpen.value = false;
    await loadDkp();
  } catch (e: unknown) {
    dkpAdjustError.value = e instanceof Error ? e.message : 'Не удалось изменить баланс ДКП.';
  } finally {
    dkpAdjustSaving.value = false;
  }
}

function openExcludeDialog() {
  excludeError.value = null;
  excludeDialogOpen.value = true;
}

function closeExcludeDialog() {
  if (!excluding.value) {
    excludeDialogOpen.value = false;
    excludeError.value = null;
  }
}

async function confirmExclude() {
  if (!props.guildId || !props.characterId || excluding.value) return;
  excluding.value = true;
  excludeError.value = null;
  try {
    await guildsApi.excludeGuildMember(props.guildId, props.characterId);
    excludeDialogOpen.value = false;
    backToRoster();
  } catch (e) {
    excludeError.value = e instanceof Error ? e.message : 'Не удалось исключить участника';
  } finally {
    excluding.value = false;
  }
}

const tagDeleteDialogOpen = ref(false);
const tagToDelete = ref<Tag | null>(null);
const tagDeleteLoading = ref(false);
const tagDeleteError = ref<string | null>(null);

/** Удаление тега доступно только для гильдейского тега этой гильдии при наличии права. */
function canDeleteTagHandler(tag: Tag): boolean {
  if (!canDeleteGuildTag.value) return false;
  return tag.used_by_guild_id != null && Number(tag.used_by_guild_id) === props.guildId;
}

function openTagDeleteConfirm(tag: Tag) {
  tagToDelete.value = tag;
  tagDeleteError.value = null;
  tagDeleteDialogOpen.value = true;
}

async function confirmDeleteGuildTag() {
  const t = tagToDelete.value;
  if (!t || tagDeleteLoading.value) return;
  tagDeleteLoading.value = true;
  tagDeleteError.value = null;
  try {
    await tagsApi.deleteGuildTag(props.guildId, t.id);
    guildSelectedTagIds.value = guildSelectedTagIds.value.filter((id) => id !== t.id);
    allTags.value = allTags.value.filter((x) => x.id !== t.id);
    if (member.value) {
      member.value = {
        ...member.value,
        tags: member.value.tags.filter((x) => x.id !== t.id),
        personal_tags: (member.value.personal_tags ?? []).filter((x) => x.id !== t.id),
      };
    }
    tagDeleteDialogOpen.value = false;
    tagToDelete.value = null;
  } catch (e) {
    tagDeleteError.value = e instanceof Error ? e.message : 'Не удалось удалить тег';
  } finally {
    tagDeleteLoading.value = false;
  }
}

async function onRoleChange(newRoleId: string) {
  if (!props.guildId || !props.characterId || changingRole.value) return;
  const id = Number(newRoleId);
  if (Number.isNaN(id) || id === member.value?.guild_role?.id) return;
  changingRole.value = true;
  roleError.value = null;
  try {
    await guildsApi.updateGuildMemberRole(props.guildId, props.characterId, id);
    const role = guildRoles.value.find((r) => r.id === id);
    if (member.value && role) {
      member.value = {
        ...member.value,
        guild_role: { id: role.id, name: role.name, slug: role.slug },
      };
    }
  } catch (e) {
    roleError.value = e instanceof Error ? e.message : 'Не удалось изменить роль';
    if (member.value?.guild_role?.slug === GUILD_ROLE_SLUG_LEADER && canChangeRole.value) {
      selectedRoleId.value = '';
    } else {
      selectedRoleId.value = member.value?.guild_role ? String(member.value.guild_role.id) : '';
    }
  } finally {
    changingRole.value = false;
  }
}

async function saveTags(ids: number[]) {
  if (!member.value || !canEditGuildTags.value || tagsSaving.value) return;
  const tags = selectedTags(ids);
  guildSelectedTagIds.value = [...ids];
  tagsSaving.value = true;
  tagsError.value = null;
  try {
    await guildsApi.updateGuildMemberTags(props.guildId, props.characterId, ids);
    member.value = { ...member.value, tags };
  } catch (cause) {
    applyMemberGuildTags(member.value);
    tagsError.value = cause instanceof Error ? cause.message : 'Не удалось сохранить теги';
  } finally {
    tagsSaving.value = false;
  }
}

onMounted(loadData);
</script>


<template>
  <NotFoundPage v-if="rosterAccessForbiddenRedirect" />
  <JournalFeed v-else aria-label="Участник гильдии">
    <nav aria-label="Навигация по гильдии" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <RouterLink
        :to="{ name: 'guild-roster', params: { id: guildId } }"
        class="inline-flex min-h-10 items-center gap-2 rounded text-sm text-muted-foreground hover:text-foreground hover:underline"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        К составу гильдии
      </RouterLink>
      <GuildIdentityLink v-if="guild && member" :guild="guild" />
    </nav>

    <Card v-if="loading" role="status" class="flex items-center gap-4 rounded-2xl p-5 shadow-none sm:p-8">
      <span class="sr-only">Загрузка участника</span>
      <Skeleton class="size-16 shrink-0 rounded-2xl sm:size-20" />
      <div class="grid flex-1 gap-3">
        <Skeleton class="h-6 w-1/2" />
        <Skeleton class="h-4 w-1/3" />
      </div>
    </Card>
    <Card v-else-if="error" class="grid justify-items-start gap-4 rounded-2xl p-6 shadow-none">
      <h1 class="text-xl font-semibold">Карточка участника недоступна</h1>
      <p role="alert" class="text-sm text-muted-foreground">{{ error }}</p>
      <Button variant="outline" @click="loadData">Повторить</Button>
    </Card>

    <template v-else-if="member && guild">
      <Card class="min-w-0 rounded-2xl shadow-none">
        <header class="flex flex-wrap items-center justify-between gap-5 p-5 sm:p-7">
          <div class="flex min-w-0 flex-[1_1_18rem] items-center gap-4 sm:gap-5">
            <Avatar
              :src="storageImageUrl(member.avatar_url)"
              :fallback="avatarFallback(member.name)"
              aria-hidden="true"
              alt=""
              class="size-16 shrink-0 rounded-2xl border sm:size-20"
              fallback-class="rounded-none bg-muted text-xl font-semibold text-muted-foreground sm:text-2xl"
            />
            <div class="grid min-w-0 gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <h1 class="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-3xl">
                  {{ member.name }}
                </h1>
                <Badge v-if="member.is_shadow" variant="outline" class="font-normal text-muted-foreground">
                  Без аккаунта
                </Badge>
                <ShadowMemberNickname
                  v-if="canEditShadow"
                  :guild-id="guildId"
                  :character-id="member.character_id"
                  :name="member.name"
                  @renamed="member.name = $event"
                />
              </div>
              <ul v-if="member.game_classes?.length" aria-label="Классы персонажа" class="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
                <li v-for="gameClass in member.game_classes" :key="gameClass.id" class="min-w-0 wrap-anywhere">
                  <CharacterClassBadge :game-class="gameClass" />
                </li>
              </ul>
            </div>
          </div>
          <div v-if="member.guild_role || canEditRole || isGuildLeaderCharacter" class="grid min-w-0 max-w-full gap-1.5 sm:max-w-64">
            <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Shield class="size-3.5 shrink-0" aria-hidden="true" />
              <Label v-if="canEditRole" for="member-role" class="text-xs font-normal">Роль в гильдии</Label>
              <span v-else>Роль в гильдии</span>
            </div>
            <p v-if="member.guild_role && (!canEditRole || hasMemberLeaderRoleSlug)" class="text-sm font-semibold wrap-anywhere">
              {{ member.guild_role.name }}
            </p>
            <Select
              v-if="canEditRole"
              id="member-role"
              v-model="selectedRoleId"
              :options="roleOptions"
              :disabled="changingRole"
              :placeholder="hasMemberLeaderRoleSlug ? 'Сменить на другую роль' : 'Выберите роль'"
              trigger-class="min-h-10 w-full min-w-36 max-w-full rounded-lg"
              content-class="reading-theme"
              @update:model-value="onRoleChange"
            />
            <p v-if="isGuildLeaderCharacter || (canEditRole && hasMemberLeaderRoleSlug)" class="text-xs text-muted-foreground">
              Лидер назначается в настройках гильдии.
            </p>
            <span v-if="changingRole" role="status" class="text-xs text-muted-foreground">Сохранение…</span>
            <p v-if="roleError" role="alert" class="text-xs text-destructive">{{ roleError }}</p>
          </div>
        </header>

        <section
          v-if="canEditShadow || canLinkShadow || (canExclude && !member.is_shadow)"
          aria-labelledby="member-management"
          class="grid min-w-0 gap-4 border-t bg-muted/25 px-5 py-4 sm:px-7 sm:py-5"
        >
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 id="member-management" class="flex items-center gap-2.5 text-base font-semibold tracking-tight">
              <span class="grid size-8 shrink-0 place-items-center rounded-lg border bg-card">
                <SlidersHorizontal class="size-4" aria-hidden="true" />
              </span>
              Управление участником
            </h2>
            <div v-if="canEditShadow" class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <ShadowMemberEditor :guild="guild" :member="member" reading-layout @saved="loadData" />
              <Button variant="ghost" class="min-h-11 gap-2 rounded-lg px-3" @click="archiveOpen = true">
                <Archive class="size-4" aria-hidden="true" />
                Архивировать
              </Button>
            </div>
            <Button
              v-if="canExclude && !member.is_shadow"
              variant="outline"
              class="min-h-11 gap-2 rounded-lg text-destructive hover:text-destructive"
              :disabled="excluding"
              @click="openExcludeDialog"
            >
              <UserMinus class="size-4" aria-hidden="true" />
              Исключить из гильдии
            </Button>
          </div>
          <ShadowClaimLink
            v-if="canLinkShadow"
            :key="guildId + '-' + characterId"
            :guild-id="guildId"
            :character-id="characterId"
            :shadow-name="member.name"
          />
        </section>

        <section aria-labelledby="member-tags" class="grid gap-3 border-t px-5 py-4 sm:px-7 sm:py-5">
          <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 id="member-tags" class="text-sm font-semibold">Теги</h2>
            <Button
              v-if="canEditGuildTags"
              variant="ghost"
              size="sm"
              class="gap-1.5 rounded-lg text-muted-foreground"
              :aria-expanded="editingTags"
              :disabled="tagsSaving"
              @click="editingTags = !editingTags"
            >
              <Pencil v-if="!editingTags" class="size-3.5" aria-hidden="true" />
              {{ editingTags ? 'Готово' : 'Изменить теги' }}
            </Button>
          </div>
          <RosterMemberTags
            v-if="displayedTags.tags.length || displayedTags.personal_tags.length"
            :member="displayedTags"
            :show-all="editingTags"
          >
            <template #action="{ tag, source }">
              <button
                v-if="editingTags && canEditGuildTags && source === 'guild'"
                type="button"
                class="inline-flex size-4 shrink-0 items-center justify-center rounded hover:text-destructive focus-visible:outline-ring"
                :aria-label="'Снять тег «' + tag.name + '»'"
                :disabled="tagsSaving"
                @click="saveTags(guildSelectedTagIds.filter(id => id !== tag.id))"
              >
                <X class="size-3" aria-hidden="true" />
              </button>
            </template>
          </RosterMemberTags>
          <p v-else class="text-sm text-muted-foreground">Нет тегов</p>
          <TagAddCombobox
            v-if="editingTags && canEditGuildTags"
            v-model:all-tags="allTags"
            :selected-tag-ids="guildSelectedTagIds"
            :input-id="tagComboInputId"
            :allow-create-tag="canCreateGuildTag"
            :tag-create-guild-id="guildId"
            :can-delete-tag="canDeleteTagHandler"
            :disabled="tagsSaving"
            class="w-full max-w-md"
            content-class="reading-theme"
            label="Добавить тег гильдии"
            @update:selected-tag-ids="saveTags"
            @delete-tag="openTagDeleteConfirm"
          />
          <p v-if="tagsSaving" role="status" class="text-xs text-muted-foreground">Сохранение…</p>
          <p v-if="tagsError" role="alert" class="text-sm text-destructive">{{ tagsError }}</p>
        </section>
      </Card>

      <div
        class="grid min-w-0 items-start gap-5"
        :class="(dkpEnabled || dkpBalanceError) && 'lg:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]'"
      >
        <Card v-if="dkpEnabled || dkpBalanceError" class="grid min-w-0 gap-4 rounded-2xl p-5 shadow-none sm:p-6">
          <h2 class="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Coins class="size-5 text-muted-foreground" aria-hidden="true" />
            Очки ДКП
          </h2>
          <dl v-if="dkpEnabled" class="divide-y">
            <div class="flex min-h-12 items-center gap-2">
              <dt class="mr-auto text-sm text-muted-foreground">Баланс</dt>
              <dd class="flex items-center gap-1.5">
                <span class="text-xl font-semibold tabular-nums">{{ dkpBalanceLoading ? '…' : dkpBalance ?? '—' }}</span>
                <Button
                  v-if="canManageDkp"
                  variant="ghost"
                  size="icon"
                  class="size-9 rounded-full bg-muted/50 text-muted-foreground hover:text-foreground"
                  aria-label="Изменить баланс"
                  title="Изменить баланс"
                  :disabled="dkpBalanceLoading || dkpBalance === null"
                  @click="openDkpAdjustDialog"
                >
                  <Pencil class="size-4" aria-hidden="true" />
                </Button>
              </dd>
            </div>
            <div class="flex min-h-12 items-center gap-2">
              <dt class="mr-auto text-sm text-muted-foreground">Коэффициент</dt>
              <dd class="flex items-center gap-1.5">
                <span class="text-xl font-semibold tabular-nums">{{ member.dkp_coefficient ?? 1 }}</span>
                <Button
                  v-if="canManageDkpCoefficient"
                  variant="ghost"
                  size="icon"
                  class="size-9 rounded-full bg-muted/50 text-muted-foreground hover:text-foreground"
                  aria-label="Изменить коэффициент"
                  title="Изменить коэффициент"
                  @click="openDkpCoefficientDialog"
                >
                  <Pencil class="size-4" aria-hidden="true" />
                </Button>
              </dd>
            </div>
          </dl>
          <template v-if="dkpBalanceError">
            <p role="alert" class="text-sm text-destructive">{{ dkpBalanceError }}</p>
            <Button variant="outline" size="sm" class="justify-self-start" :disabled="dkpBalanceLoading" @click="loadDkp">
              Повторить
            </Button>
          </template>
          <RouterLink
            v-if="memberLedgerLink"
            :to="memberLedgerLink"
            class="reading-link flex min-h-10 items-center gap-2 border-t pt-3 text-sm"
          >
            <History class="size-4" aria-hidden="true" />
            История ДКП
            <ArrowUpRight class="ml-auto size-4" aria-hidden="true" />
          </RouterLink>
        </Card>
        <MemberBankGrants :guild-id="guildId" :character-id="characterId" />
      </div>

    </template>

    <ConfirmDialog
      v-if="canEditShadow"
      v-model:open="archiveOpen"
      class="reading-theme"
      title="Архивировать участника?"
      description="Карточка исчезнет из состава. История сохранится, а ссылка для привязки перестанет действовать."
      confirm-label="Архивировать"
      :loading="archiving"
      @confirm="archiveShadow"
    >
      <template v-if="archiveError" #description>{{ archiveError }}</template>
    </ConfirmDialog>

    <ResponsiveModal
      class="reading-theme"
      :open="dkpCoefficientDialogOpen"
      size="compact"
      flush
      :dismissible="!dkpCoefficientSaving"
      :aria-describedby="undefined"
      @update:open="closeDkpCoefficientDialog"
    >
      <div class="border-b border-border px-4 py-3">
        <DialogTitle class="text-base font-semibold">Коэффициент ДКП</DialogTitle>
        <p v-if="member" class="mt-0.5 truncate text-xs text-muted-foreground">
          {{ member.name }} · для расчёта очков на событиях
        </p>
      </div>
      <div class="space-y-4 px-4 py-4">
        <div class="space-y-2">
          <Label for="dkp-coefficient-value">Коэффициент *</Label>
          <Input
            id="dkp-coefficient-value"
            v-model="dkpCoefficientValue"
            type="number"
            min="0"
            :max="DKP_COEFFICIENT_MAX"
            step="0.1"
            class="h-9"
            placeholder="1"
            :disabled="dkpCoefficientSaving"
            required
          />
          <p class="text-xs text-muted-foreground">
            По умолчанию 1. Подставляется при добавлении участника в событие.
          </p>
        </div>
        <p v-if="dkpCoefficientError" class="text-sm text-destructive">{{ dkpCoefficientError }}</p>
      </div>
      <div class="flex flex-col-reverse gap-2 border-t border-border px-4 py-3 sm:flex-row sm:justify-end">
        <Button variant="outline" :disabled="dkpCoefficientSaving" @click="closeDkpCoefficientDialog">
          Отмена
        </Button>
        <Button :disabled="dkpCoefficientSaving" @click="submitDkpCoefficient">
          {{ dkpCoefficientSaving ? 'Сохранение…' : 'Сохранить' }}
        </Button>
      </div>
    </ResponsiveModal>

    <ResponsiveModal
      class="reading-theme"
      :open="dkpAdjustDialogOpen"
      size="medium"
      flush
      :dismissible="!dkpAdjustSaving"
      :aria-describedby="undefined"
      @update:open="closeDkpAdjustDialog"
    >
      <div class="border-b border-border px-4 py-3">
        <DialogTitle class="text-base font-semibold">Очки ДКП</DialogTitle>
        <p v-if="member" class="mt-0.5 truncate text-xs text-muted-foreground">
          {{ member.name }} · сейчас {{ dkpBalance ?? 0 }}
        </p>
      </div>
      <div class="space-y-4 px-4 py-4">
        <div class="space-y-2">
          <Label for="dkp-adjust-amount">Количество очков *</Label>
          <Input
            id="dkp-adjust-amount"
            v-model="dkpAdjustAmount"
            type="number"
            min="1"
            step="1"
            class="h-9"
            placeholder="Например, 10"
            :disabled="dkpAdjustSaving"
            required
          />
        </div>
        <div class="space-y-2">
          <Label for="dkp-adjust-reason">Комментарий</Label>
          <textarea
            id="dkp-adjust-reason"
            v-model="dkpAdjustReason"
            rows="2"
            :maxlength="DKP_REASON_MAX_LENGTH"
            class="flex min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            placeholder="Необязательно"
            :disabled="dkpAdjustSaving"
          />
        </div>
        <p v-if="dkpAdjustError" class="text-sm text-destructive">{{ dkpAdjustError }}</p>
      </div>
      <div class="flex flex-col-reverse gap-2 border-t border-border px-4 py-3 sm:flex-row sm:justify-end">
        <Button variant="outline" :disabled="dkpAdjustSaving" @click="closeDkpAdjustDialog">Отмена</Button>
        <Button variant="destructive" :disabled="dkpAdjustSaving" @click="submitDkpAdjust('debit')">
          {{ dkpAdjustSaving ? 'Сохранение…' : 'Списать' }}
        </Button>
        <Button :disabled="dkpAdjustSaving" @click="submitDkpAdjust('credit')">
          {{ dkpAdjustSaving ? 'Сохранение…' : 'Начислить' }}
        </Button>
      </div>
    </ResponsiveModal>

    <ConfirmDialog
      class="reading-theme"
      :open="excludeDialogOpen"
      title="Исключить из гильдии"
      confirm-label="Исключить"
      confirm-variant="destructive"
      :loading="excluding"
      @confirm="confirmExclude"
      @update:open="(v) => { if (!v) closeExcludeDialog(); }"
    >
      <template #description>
        <p v-if="member && guild">
          Исключить персонажа
          <span class="font-medium text-foreground">{{ member.name }}</span>
          из гильдии
          <span class="font-medium text-foreground">«{{ guild.name }}»</span>?
          Это действие нельзя отменить.
        </p>
        <p v-else>Исключить этого участника из гильдии? Это действие нельзя отменить.</p>
        <p v-if="excludeError" class="mt-2 text-sm text-destructive">{{ excludeError }}</p>
      </template>
    </ConfirmDialog>

    <ConfirmDialog
      class="reading-theme"
      :open="tagDeleteDialogOpen"
      title="Удалить тег гильдии"
      confirm-label="Удалить"
      confirm-variant="destructive"
      :loading="tagDeleteLoading"
      @confirm="confirmDeleteGuildTag"
      @update:open="(v) => { if (!v && !tagDeleteLoading) { tagDeleteDialogOpen = false; tagToDelete = null; tagDeleteError = null; } }"
    >
      <template #description>
        <p v-if="tagToDelete">
          Удалить тег
          <span class="font-medium text-foreground">«{{ tagToDelete.name }}»</span>
          из гильдии? Тег будет снят со всех участников. Это действие нельзя отменить.
        </p>
        <p v-else>Удалить тег из гильдии? Это действие нельзя отменить.</p>
        <p v-if="tagDeleteError" class="mt-2 text-sm text-destructive">{{ tagDeleteError }}</p>
      </template>
    </ConfirmDialog>
  </JournalFeed>
</template>
