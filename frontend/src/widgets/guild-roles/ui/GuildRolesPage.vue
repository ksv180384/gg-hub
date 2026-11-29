<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import GuildIdentityLink from '@/entities/guild/GuildIdentityLink.vue';
import type { PermissionGroupDto } from '@/shared/api/accessApi';
import type { ApiError } from '@/shared/api/errors';
import { guildsApi, type Guild, type GuildRole } from '@/shared/api/guildsApi';
import { Button, Card, Skeleton } from '@/shared/ui';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import GuildRoleCreateDialog from './GuildRoleCreateDialog.vue';
import GuildRolePermissions from './GuildRolePermissions.vue';
import GuildRolePicker from './GuildRolePicker.vue';

const props = defineProps<{ guildId: number }>();
const router = useRouter();
const guild = ref<Guild | null>(null);
const roles = ref<GuildRole[]>([]);
const groups = ref<PermissionGroupDto[]>([]);
const myPermissions = ref<string[]>([]);
const selectedId = ref<number | null>(null);
const selectedRole = computed(() => roles.value.find(role => role.id === selectedId.value));
const loading = ref(true);
const loadError = ref('');
const createOpen = ref(false);
const savingRoles = ref(new Set<number>());
const saveErrors = ref(new Map<number, string>());
const deletionTarget = ref<GuildRole | null>(null);
const deleting = ref(false);
const deleteError = ref('');
let mounted = true;

const canAdd = computed(() => myPermissions.value.includes('dobavliat-rol'));
const canEdit = computed(() => myPermissions.value.includes('izmeniat-prava-roli'));

function canDelete(role: GuildRole) {
  return myPermissions.value.includes('udaliat-rol') && !['leader', 'novice'].includes(role.slug);
}

async function load() {
  loading.value = true;
  loadError.value = '';
  try {
    const [guildData, rolesData, permissionGroups] = await Promise.all([
      guildsApi.getGuildForSettings(props.guildId),
      guildsApi.getGuildRoles(props.guildId),
      guildsApi.getGuildPermissionGroups(props.guildId),
    ]);
    guild.value = guildData;
    roles.value = rolesData.roles;
    selectedId.value = rolesData.roles[0]?.id ?? null;
    myPermissions.value = rolesData.myPermissionSlugs;
    groups.value = permissionGroups;
  } catch (cause) {
    if (!mounted) return;
    const status = (cause as ApiError)?.status;
    if (status === 403 || status === 404) {
      await router.replace({ name: 'guild-settings', params: { id: props.guildId } });
      return;
    }
    loadError.value = cause instanceof Error ? cause.message : 'Не удалось загрузить роли.';
  } finally {
    loading.value = false;
  }
}

function roleCreated(role: GuildRole) {
  roles.value.push(role);
  selectedId.value = role.id;
  createOpen.value = false;
}

async function togglePermission(permissionId: number) {
  const role = selectedRole.value;
  if (!role || role.slug === 'leader' || !canEdit.value || savingRoles.value.has(role.id)) return;
  const assigned = new Set(role.permissions?.map(permission => permission.id));
  if (assigned.has(permissionId)) assigned.delete(permissionId);
  else assigned.add(permissionId);
  savingRoles.value.add(role.id);
  saveErrors.value.delete(role.id);
  try {
    const updated = await guildsApi.updateGuildRolePermissions(props.guildId, role.id, [...assigned]);
    roles.value = roles.value.map(item => item.id === role.id ? updated : item);
  } catch (cause) {
    saveErrors.value.set(role.id, cause instanceof Error ? cause.message : 'Не удалось сохранить права.');
  } finally {
    savingRoles.value.delete(role.id);
  }
}

function closeDelete() {
  if (deleting.value) return;
  deletionTarget.value = null;
  deleteError.value = '';
}

async function deleteRole() {
  const role = deletionTarget.value;
  if (!role || !canDelete(role) || deleting.value || savingRoles.value.has(role.id)) return;
  deleting.value = true;
  deleteError.value = '';
  try {
    await guildsApi.deleteGuildRole(props.guildId, role.id);
    roles.value = roles.value.filter(item => item.id !== role.id);
    if (selectedId.value === role.id) selectedId.value = roles.value[0]?.id ?? null;
    deletionTarget.value = null;
  } catch (cause) {
    deleteError.value = cause instanceof Error ? cause.message : 'Не удалось удалить роль.';
  } finally {
    deleting.value = false;
  }
}

onMounted(load);
onUnmounted(() => { mounted = false; });
</script>

<template>
  <JournalFeed aria-labelledby="guild-roles-title">
    <header class="flex items-center justify-between gap-3 sm:gap-4">
      <h1 id="guild-roles-title" class="min-w-0 text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">
        Роли и права
      </h1>
      <div v-if="guild" class="ml-auto flex min-w-0 max-w-[48%] shrink-0 justify-end">
        <GuildIdentityLink :guild="guild" />
      </div>
    </header>

    <div v-if="loading" role="status" class="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <span class="sr-only">Загрузка ролей…</span>
      <Skeleton class="h-24 rounded-2xl lg:h-52" />
      <Skeleton class="h-72 rounded-2xl" />
    </div>
    <Card v-else-if="loadError" class="grid justify-items-start gap-3 rounded-2xl p-5 shadow-none">
      <p role="alert" class="text-sm text-destructive">{{ loadError }}</p>
      <Button variant="outline" size="sm" @click="load">Повторить</Button>
    </Card>
    <div v-else class="grid min-w-0 items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <GuildRolePicker
        :roles="roles"
        :selected-id="selectedId"
        :can-add="canAdd"
        @select="selectedId = $event"
        @create="createOpen = true"
      />
      <GuildRolePermissions
        v-if="selectedRole"
        :role="selectedRole"
        :groups="groups"
        :can-edit="canEdit"
        :can-delete="canDelete(selectedRole)"
        :saving="savingRoles.has(selectedRole.id)"
        :error="saveErrors.get(selectedRole.id)"
        @toggle="togglePermission"
        @delete="deletionTarget = selectedRole ?? null"
      />
    </div>

    <GuildRoleCreateDialog
      v-if="createOpen && canAdd"
      :guild-id="guildId"
      @created="roleCreated"
      @close="createOpen = false"
    />
    <ConfirmDialog
      :open="Boolean(deletionTarget)"
      class="reading-theme"
      title="Удалить роль?"
      confirm-label="Удалить"
      cancel-label="Отмена"
      :loading="deleting"
      @confirm="deleteRole"
      @update:open="!$event && closeDelete()"
    >
      <template #description>
        <span class="wrap-anywhere">Участники потеряют роль «{{ deletionTarget?.name }}».</span>
        <span v-if="deleteError" role="alert" class="mt-2 block text-destructive">{{ deleteError }}</span>
      </template>
    </ConfirmDialog>
  </JournalFeed>
</template>
