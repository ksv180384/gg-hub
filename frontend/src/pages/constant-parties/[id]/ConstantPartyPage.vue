<script setup lang="ts">
import HistoryRetentionNote from '@/shared/ui/HistoryRetentionNote.vue';
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { TabsContent, TabsList, TabsRoot, TabsTrigger, type DateRange } from 'radix-vue';
import {
  ArrowLeft,
  Crown,
  History,
  Mail,
  MailPlus,
  MapPin,
  MessageCircle,
  Package,
  UsersRound,
  Gift,
  KeyRound,
  LogOut,
  MoreHorizontal,
  PackagePlus,
  Pencil,
  Trash2,
  UserMinus,
} from '@lucide/vue';
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Avatar,
  Card,
  Label,
  Skeleton,
  Select,
  type SelectOption,
} from '@/shared/ui';
import type { Character } from '@/shared/api/charactersApi';
import {
  constantPartiesApi,
  type ConstantParty,
  type ConstantPartyChatMessage,
  type ConstantPartyChatReceiptSummary,
  type ConstantPartyFormerMember,
  type ConstantPartyInvitation,
  type ConstantPartyStorageGrant,
  type ConstantPartyStorageItem,
  type ConstantPartyStorageLog,
} from '@/shared/api/constantPartiesApi';
import { useSiteContextStore } from '@/stores/siteContext';
import { useAuthStore } from '@/stores/auth';
import { useConstantPartyChatSocket } from '@/shared/lib/useConstantPartyChatSocket';
import JournalFeed from '@/shared/ui/post/JournalFeed.vue';
import { storageImageUrl } from '@/shared/lib/storageImageUrl';
import PartyGrantHistory from './PartyGrantHistory.vue';
import CreatePartyShadowDialog from './CreatePartyShadowDialog.vue';
import LinkPartyShadowDialog from './LinkPartyShadowDialog.vue';
import PartyRoster from './PartyRoster.vue';
import type { RosterCharacter } from './rosterCharacter';
import ConfirmDialog from '@/shared/ui/confirm-dialog/ConfirmDialog.vue';
import StorageItemDialog from './StorageItemDialog.vue';
import GrantStorageItemDialog from './GrantStorageItemDialog.vue';
import InviteCharacterDialog from './InviteCharacterDialog.vue';
import StorageLogsTab from './StorageLogsTab.vue';

const constantPartyChatEnabled = ['1', 'true', 'yes', 'on'].includes(
  String(import.meta.env.VITE_CONSTANT_PARTY_CHAT_ENABLED ?? '').toLowerCase(),
);
const constantPartyChatEnabledRef = computed(() => constantPartyChatEnabled);
const ConstantPartyChatTab = defineAsyncComponent(
  () => import('./ConstantPartyChatTab.vue'),
);
const props = defineProps<{ id: number }>();
const router = useRouter();
const siteContext = useSiteContextStore();
const auth = useAuthStore();
const partyId = computed(() => props.id);
const party = ref<ConstantParty | null>(null);
const invitations = ref<ConstantPartyInvitation[]>([]);
const messages = ref<ConstantPartyChatMessage[]>([]);
const storageItems = ref<ConstantPartyStorageItem[]>([]);
const storageLogs = ref<ConstantPartyStorageLog[]>([]);
const storageLogsLoading = ref(false);
const storageLogsPage = ref(1);
const storageLogsLastPage = ref(1);
const storageLogsSort = ref<'asc' | 'desc'>('desc');
const storageLogsDateRange = shallowRef<DateRange>({
  start: undefined,
  end: undefined,
});
const addStorageItemDialogOpen = ref(false);
const addStorageItemSaving = ref(false);
const grantStorageItemDialogOpen = ref(false);
const grantStorageItemSaving = ref(false);
const editingStorageItem = ref<ConstantPartyStorageItem | null>(null);
const storageItemSaving = ref(false);
const formerMembers = ref<ConstantPartyFormerMember[]>([]);
const selectedHistoryCharacterId = ref<number | null>(null);
const selectedHistoryCharacterName = ref('');
const selectedKey = ref('');
const characterGrants = ref<ConstantPartyStorageGrant[]>([]);
const loadingCharacterGrants = ref(false);
const loading = ref(true);
const error = ref<string | null>(null);
const activeTab = ref<'members' | 'chat' | 'storage' | 'logs' | 'invitations'>('members');
const inviteQuery = ref('');
const inviteCandidates = ref<Character[]>([]);
const searchingInviteCandidates = ref(false);
const invitingCharacterId = ref<number | null>(null);
const inviteMessage = ref('');
let inviteSearchTimer: ReturnType<typeof setTimeout> | null = null;
let inviteSearchRequestId = 0;
let historyRequestId = 0;
let storageLogsRequestId = 0;
const chatBody = ref('');
const chatLoading = ref(false);
const chatSending = ref(false);
const storageContext = ref({ can_manage_storage: false, my_member_id: 0, my_character_id: 0 });
const rosterFilter = ref<'all' | 'active' | 'inactive'>('active');
const historySearch = ref('');
const historyDateRange = shallowRef<DateRange>({
  start: undefined,
  end: undefined,
});
const historyDateFrom = computed(() => historyDateRange.value.start?.toString() ?? '');
const historyDateTo = computed(() => historyDateRange.value.end?.toString() ?? '');
const storageLogsDateFrom = computed(() => storageLogsDateRange.value.start?.toString() ?? '');
const storageLogsDateTo = computed(() => storageLogsDateRange.value.end?.toString() ?? '');
const visibleGrantCount = ref(5);
type InvitationStatusFilter = 'all' | ConstantPartyInvitation['status'];

const inviteDialogOpen = ref(false);
const createShadowOpen = ref(false);
const linkShadow = ref<RosterCharacter | null>(null);
const invitationStatusFilter = ref<InvitationStatusFilter>('all');


const memberActionLoading = ref(false);
const transferLeadershipTarget = ref<RosterCharacter | null>(null);
const removeMemberTarget = ref<RosterCharacter | null>(null);
const leavePartyDialogOpen = ref(false);
const dissolvePartyDialogOpen = ref(false);
const dissolvePartyLoading = ref(false);
const dialogOpen = computed(() => Boolean(
  inviteDialogOpen.value || editingStorageItem.value || addStorageItemDialogOpen.value
  || grantStorageItemDialogOpen.value || transferLeadershipTarget.value || removeMemberTarget.value
  || leavePartyDialogOpen.value || dissolvePartyDialogOpen.value,
));
watch(dialogOpen, () => { error.value = null; }, { flush: 'sync' });

const myMember = computed(() => party.value?.my_member ?? null);
const canManageStorage = computed(() => storageContext.value.can_manage_storage || myMember.value?.role === 'leader');
const myCharacterId = computed(() => storageContext.value.my_character_id || myMember.value?.character_id || null);
const isCurrentUserLeader = computed(() => (
  myMember.value?.role === 'leader'
));
const tabs = computed(() => [
  { value: 'members', label: 'Состав', icon: UsersRound },
  ...(constantPartyChatEnabled ? [{ value: 'chat', label: 'Чат', icon: MessageCircle }] : []),
  { value: 'storage', label: 'Хранилище', icon: Package },
  ...(canManageStorage.value ? [{ value: 'invitations', label: 'Приглашения', icon: Mail }] : []),
  { value: 'logs', label: 'Журнал', icon: History },
]);
const members = computed(() => party.value?.members ?? []);
const rosterCharacters = computed<RosterCharacter[]>(() => [
  ...members.value.map((member) => ({
    key: 'active-' + member.id,
    characterId: member.character_id,
    name: member.character?.name ?? 'Персонаж',
    avatarUrl: member.character?.avatar_url ?? null,
    isActive: true,
    isShadow: member.character?.user_id === null,
    shadowGuildId: member.shadow_guild_id ?? null,
    shadowPartyId: member.shadow_party_id ?? null,
    joinedAt: member.joined_at,
    role: member.role,
    canManageStorage: member.can_manage_storage,
    memberId: member.id,
    leftAt: null,
  })),
  ...formerMembers.value.map((member) => ({
    key: 'inactive-' + member.id,
    characterId: member.character_id,
    name: member.character?.name ?? 'Персонаж',
    avatarUrl: member.character?.avatar_url ?? null,
    isActive: false,
    isShadow: member.character?.user_id === null,
    shadowGuildId: null,
    shadowPartyId: null,
    joinedAt: member.joined_at,
    role: 'member' as const,
    canManageStorage: false,
    memberId: null,
    leftAt: member.left_at,
  })),
]);
const filteredRosterCharacters = computed(() => rosterCharacters.value.filter((character) => {
  if (rosterFilter.value === 'active') return character.isActive;
  if (rosterFilter.value === 'inactive') return !character.isActive;
  return true;
}));
const selectedRosterCharacter = computed(() => rosterCharacters.value.find(
  (character) => character.key === selectedKey.value,
) ?? null);
const filteredCharacterGrants = computed(() => {
  const search = historySearch.value.trim().toLowerCase();
  const from = historyDateFrom.value
    ? new Date(historyDateFrom.value + 'T00:00:00').getTime()
    : null;
  const to = historyDateTo.value
    ? new Date(historyDateTo.value + 'T23:59:59.999').getTime()
    : null;

  return characterGrants.value.filter((grant) => {
    const grantedAt = grant.granted_at ? new Date(grant.granted_at).getTime() : null;
    if (search && !grant.item?.name.toLowerCase().includes(search)) return false;
    if (from !== null && (grantedAt === null || grantedAt < from)) return false;
    if (to !== null && (grantedAt === null || grantedAt > to)) return false;
    return true;
  });
});
const visibleCharacterGrants = computed(() => filteredCharacterGrants.value.slice(0, visibleGrantCount.value));
const totalCharacterGrantQuantity = computed(() => characterGrants.value.reduce(
  (total, grant) => total + grant.quantity,
  0,
));
const invitationStatusOptions: SelectOption[] = [
  { value: 'all', label: 'Все статусы' },
  { value: 'pending', label: 'Ожидает ответа' },
  { value: 'accepted', label: 'Принято' },
  { value: 'declined', label: 'Отклонено' },
  { value: 'revoked', label: 'Отозвано' },
  { value: 'expired', label: 'Истекло' },
];
const filteredInvitations = computed(() => invitations.value.filter((invitation) => (
  invitationStatusFilter.value === 'all'
  || invitation.status === invitationStatusFilter.value
)));

const {
  connected: chatSocketConnected,
  authenticated: chatSocketAuthenticated,
  onlineCharacters: chatOnlineCharacters,
} = useConstantPartyChatSocket({
  enabled: constantPartyChatEnabledRef,
  partyId,
  characterId: myCharacterId,
  getToken: getChatSocketToken,
  onMessageCreated: onSocketMessageCreated,
  onReceiptsChanged: applyReceiptSummaries,
  onMessageDeleted: onSocketMessageDeleted,
});

function invitationStatusLabel(status: ConstantPartyInvitation['status']) {
  return invitationStatusOptions.find((option) => option.value === status)?.label ?? status;
}

function invitationStatusClass(status: ConstantPartyInvitation['status']) {
  if (status === 'accepted') return 'border-emerald-600/30 text-emerald-700 dark:text-emerald-400';
  if (status === 'declined') return 'border-destructive/30 text-destructive';
  if (status === 'pending') return 'border-amber-600/30 text-amber-700 dark:text-amber-400';
  return 'text-muted-foreground';
}

async function load() {
  loading.value = true;
  error.value = null;
  try {
    if (!siteContext.game || !Number.isSafeInteger(partyId.value) || partyId.value <= 0) {
      error.value = siteContext.game ? 'КП не найдена.' : 'Выберите игру, чтобы открыть КП.';
      return;
    }

    const [partyResult, contextResult] = await Promise.all([
      constantPartiesApi.get(partyId.value, siteContext.game.id),
      constantPartiesApi.storageContext(partyId.value),
    ]);
    party.value = partyResult;
    storageContext.value = contextResult;
    await Promise.all([
      canManageStorage.value ? loadInvitations() : Promise.resolve(),
      loadMessages(),
      loadStorage(),
      loadFormerMembers(),
    ]);

    await syncRosterSelection();
    if (activeTab.value === 'invitations' && !canManageStorage.value) activeTab.value = 'members';
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось загрузить конст пати.';
  } finally {
    loading.value = false;
  }
}

async function shadowCreated(memberId: number) {
  createShadowOpen.value = false;
  rosterFilter.value = 'active';
  selectedKey.value = 'active-' + memberId;
  await load();
  const created = rosterCharacters.value.find(character => character.memberId === memberId);
  if (created) await selectRosterCharacter(created);
}

async function loadInvitations() {
  invitations.value = await constantPartiesApi.listInvitations(partyId.value);
}

async function loadMessages() {
  if (!constantPartyChatEnabled) return;

  chatLoading.value = true;
  try {
    messages.value = await constantPartiesApi.listMessages(partyId.value);
    void acknowledgeIncomingMessages(false);
  } finally {
    chatLoading.value = false;
  }
}

async function loadStorage() {
  storageItems.value = await constantPartiesApi.listStorageItems(partyId.value);
}

async function loadStorageLogs(page = 1) {
  const requestId = ++storageLogsRequestId;
  storageLogsLoading.value = true;
  error.value = null;
  try {
    const result = await constantPartiesApi.listStorageLogs(partyId.value, {
      page,
      dateFrom: storageLogsDateFrom.value || undefined,
      dateTo: storageLogsDateTo.value || undefined,
      sort: storageLogsSort.value,
    });
    if (requestId === storageLogsRequestId) {
      storageLogs.value = result.logs;
      storageLogsPage.value = result.currentPage;
      storageLogsLastPage.value = result.lastPage;
    }
  } catch (e) {
    if (requestId === storageLogsRequestId) {
      error.value = e instanceof Error ? e.message : 'Не удалось загрузить журнал КП.';
    }
  } finally {
    if (requestId === storageLogsRequestId) {
      storageLogsLoading.value = false;
    }
  }
}

function invalidateStorageLogs() {
  storageLogsRequestId += 1;
  storageLogs.value = [];
  storageLogsPage.value = 1;
  storageLogsLastPage.value = 1;
  storageLogsLoading.value = false;
}

async function loadFormerMembers() {
  formerMembers.value = await constantPartiesApi.listFormerMembers(partyId.value);
}

async function syncRosterSelection() {
  const available = filteredRosterCharacters.value;
  if (available.some(character => character.key === selectedKey.value)) return;
  if (available[0]) {
    await selectRosterCharacter(available[0]);
  } else {
    historyRequestId++;
    selectedKey.value = '';
    selectedHistoryCharacterId.value = null;
    selectedHistoryCharacterName.value = '';
    characterGrants.value = [];
    loadingCharacterGrants.value = false;
  }
}

watch(rosterFilter, syncRosterSelection);

async function selectRosterCharacter(character: RosterCharacter) {
  selectedKey.value = character.key;
  visibleGrantCount.value = 5;
  historySearch.value = '';
  historyDateRange.value = {
    start: undefined,
    end: undefined,
  };
  await showCharacterHistory(character.characterId, character.name);
}

async function showCharacterHistory(characterId: number, characterName: string) {
  const requestId = ++historyRequestId;
  selectedHistoryCharacterId.value = characterId;
  selectedHistoryCharacterName.value = characterName;
  characterGrants.value = [];
  loadingCharacterGrants.value = true;
  error.value = null;

  try {
    const grants = await constantPartiesApi.listCharacterGrants(
      partyId.value,
      characterId,
    );
    if (requestId === historyRequestId) {
      characterGrants.value = grants;
    }
  } catch (e) {
    if (requestId === historyRequestId) {
      error.value = e instanceof Error
        ? e.message
        : 'Не удалось загрузить историю полученных предметов.';
    }
  } finally {
    if (requestId === historyRequestId) {
      loadingCharacterGrants.value = false;
    }
  }
}

function setInviteDialogOpen(value: boolean) {
  inviteDialogOpen.value = value;
  error.value = null;
  if (value) return;

  if (inviteSearchTimer !== null) {
    clearTimeout(inviteSearchTimer);
    inviteSearchTimer = null;
  }
  inviteSearchRequestId += 1;
  inviteQuery.value = '';
  inviteCandidates.value = [];
  inviteMessage.value = '';
  searchingInviteCandidates.value = false;
}

async function searchInviteCandidates() {
  const query = inviteQuery.value.trim();
  inviteCandidates.value = [];
  const requestId = ++inviteSearchRequestId;
  if (query.length < 2) {
    searchingInviteCandidates.value = false;
    return;
  }
  searchingInviteCandidates.value = true;
  try {
    const result = await constantPartiesApi.searchInviteCandidates(partyId.value, query);
    if (requestId === inviteSearchRequestId) {
      inviteCandidates.value = result;
    }
  } catch (e) {
    if (requestId === inviteSearchRequestId) {
      error.value = e instanceof Error ? e.message : 'Не удалось найти персонажей.';
    }
  } finally {
    if (requestId === inviteSearchRequestId) {
      searchingInviteCandidates.value = false;
    }
  }
}

async function invite(character: Character) {
  if (!canManageStorage.value || invitingCharacterId.value !== null) return;
  error.value = null;
  invitingCharacterId.value = character.id;
  try {
    await constantPartiesApi.invite(partyId.value, {
      character_id: character.id,
      message: inviteMessage.value.trim() || null,
    });
    setInviteDialogOpen(false);
    await loadInvitations();
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось отправить приглашение.';
  } finally {
    invitingCharacterId.value = null;
  }
}

async function toggleStorageRight(memberId: number, value: boolean) {
  memberActionLoading.value = true;
  error.value = null;
  try {
    const updatedMember = await constantPartiesApi.updateMember(
      partyId.value,
      memberId,
      { can_manage_storage: value },
    );
    const currentMember = party.value?.members?.find((member) => member.id === memberId);
    if (currentMember) {
      currentMember.can_manage_storage = updatedMember.can_manage_storage;
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось обновить права.';
  } finally {
    memberActionLoading.value = false;
  }
}

function openTransferLeadershipDialog(character: RosterCharacter) {
  transferLeadershipTarget.value = character;
}

async function confirmTransferLeadership() {
  const target = transferLeadershipTarget.value;
  if (target?.memberId === null || target?.memberId === undefined) return;

  memberActionLoading.value = true;
  error.value = null;
  try {
    await constantPartiesApi.transferLeadership(partyId.value, target.memberId);
    transferLeadershipTarget.value = null;
    await load();
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось передать лидерство.';
  } finally {
    memberActionLoading.value = false;
  }
}

function openRemoveMemberDialog(character: RosterCharacter) {
  removeMemberTarget.value = character;
}

async function confirmRemoveMember() {
  const target = removeMemberTarget.value;
  if (target?.memberId === null || target?.memberId === undefined) return;

  memberActionLoading.value = true;
  error.value = null;
  try {
    await constantPartiesApi.deleteMember(partyId.value, target.memberId);
    removeMemberTarget.value = null;
    await load();
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось исключить участника.';
  } finally {
    memberActionLoading.value = false;
  }
}

async function confirmLeaveParty() {
  if (!myMember.value || myMember.value.role === 'leader') return;

  memberActionLoading.value = true;
  error.value = null;
  try {
    await constantPartiesApi.deleteMember(partyId.value, myMember.value.id);
    leavePartyDialogOpen.value = false;
    await router.push('/my-constant-parties');
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось покинуть КП.';
  } finally {
    memberActionLoading.value = false;
  }
}


async function confirmDissolveParty() {
  if (!isCurrentUserLeader.value) return;

  dissolvePartyLoading.value = true;
  error.value = null;
  try {
    await constantPartiesApi.deleteParty(partyId.value);
    dissolvePartyDialogOpen.value = false;
    await router.push('/my-constant-parties');
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось распустить КП.';
  } finally {
    dissolvePartyLoading.value = false;
  }
}

async function getChatSocketToken(): Promise<string> {
  if (!myCharacterId.value) {
    throw new Error('Персонаж КП не выбран.');
  }

  const result = await constantPartiesApi.createChatSocketToken(
    partyId.value,
    myCharacterId.value,
  );
  return result.token;
}

function upsertChatMessage(message: ConstantPartyChatMessage) {
  const index = messages.value.findIndex((item) => item.id === message.id);
  if (index === -1) {
    messages.value = [...messages.value, message].sort((left, right) => (
      new Date(left.created_at).getTime() - new Date(right.created_at).getTime()
    ));
    return;
  }

  messages.value[index] = {
    ...messages.value[index],
    ...message,
  };
}

function applyReceiptSummaries(summaries: ConstantPartyChatReceiptSummary[]) {
  for (const summary of summaries) {
    const message = messages.value.find((item) => item.id === summary.id);
    if (!message) continue;
    Object.assign(message, summary);
  }
}

function chatIsReadable(): boolean {
  return activeTab.value === 'chat'
    && (typeof document === 'undefined' || document.visibilityState === 'visible');
}

async function acknowledgeIncomingMessages(
  markRead: boolean,
  messageIds?: number[],
) {
  if (!myCharacterId.value) return;

  const allowedIds = messageIds ? new Set(messageIds) : null;
  const incomingIds = messages.value
    .filter((message) => (
      message.character_id !== myCharacterId.value
      && (!allowedIds || allowedIds.has(message.id))
    ))
    .map((message) => message.id)
    .slice(-100);
  if (incomingIds.length === 0) return;

  try {
    const updated = markRead
      ? await constantPartiesApi.markChatMessagesRead(
          partyId.value,
          myCharacterId.value,
          incomingIds,
        )
      : await constantPartiesApi.markChatMessagesDelivered(
          partyId.value,
          myCharacterId.value,
          incomingIds,
        );
    for (const message of updated) {
      upsertChatMessage(message);
    }
  } catch {
    // Receipts are best-effort and will be retried when the chat becomes visible.
  }
}

function onSocketMessageCreated(message: ConstantPartyChatMessage) {
  upsertChatMessage(message);
  if (message.character_id !== myCharacterId.value) {
    void acknowledgeIncomingMessages(chatIsReadable(), [message.id]);
  }
}

function onSocketMessageDeleted(messageId: number) {
  messages.value = messages.value.filter((message) => message.id !== messageId);
}

function onChatVisibilityChanged() {
  if (chatIsReadable()) {
    void acknowledgeIncomingMessages(true);
  }
}

async function sendMessage() {
  if (!myCharacterId.value || !chatBody.value.trim() || chatSending.value) return;

  chatSending.value = true;
  error.value = null;
  try {
    const message = await constantPartiesApi.sendMessage(partyId.value, {
      character_id: myCharacterId.value,
      body: chatBody.value.trim(),
    });
    upsertChatMessage(message);
    chatBody.value = '';
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось отправить сообщение.';
  } finally {
    chatSending.value = false;
  }
}

async function addStorageItem(payload: { name: string; quantity: number | null }) {
  if (!canManageStorage.value || !myCharacterId.value || addStorageItemSaving.value) return;

  addStorageItemSaving.value = true;
  error.value = null;
  try {
    await constantPartiesApi.createStorageItem(partyId.value, {
      name: payload.name,
      quantity: payload.quantity,
      actor_character_id: myCharacterId.value,
    });
    addStorageItemDialogOpen.value = false;
    invalidateStorageLogs();
    await loadStorage();
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось добавить предмет.';
  } finally {
    addStorageItemSaving.value = false;
  }
}

function closeItemDialog() {
  addStorageItemDialogOpen.value = false;
  editingStorageItem.value = null;
}

function openStorageItemEditor(item: ConstantPartyStorageItem) {
  editingStorageItem.value = item;
}

async function saveStorageItem(payload: { name: string; quantity: number | null }) {
  const item = editingStorageItem.value;
  if (!item || !canManageStorage.value || !myCharacterId.value || storageItemSaving.value) return;

  storageItemSaving.value = true;
  error.value = null;
  try {
    const updatedItem = await constantPartiesApi.updateStorageItem(
      partyId.value,
      item.id,
      {
        name: payload.name,
        description: item.description,
        quantity: payload.quantity,
        tier_id: item.tier_id,
        actor_character_id: myCharacterId.value,
      },
    );
    const itemIndex = storageItems.value.findIndex((currentItem) => currentItem.id === item.id);
    if (itemIndex !== -1) {
      storageItems.value[itemIndex] = {
        ...item,
        ...updatedItem,
        grants_count: item.grants_count,
      };
    }
    editingStorageItem.value = null;
    invalidateStorageLogs();
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось обновить предмет.';
  } finally {
    storageItemSaving.value = false;
  }
}


async function grantItem(payload: {
  itemId: number;
  characterId: number;
  quantity: number;
  reason: string | null;
}) {
  if (!canManageStorage.value || !myCharacterId.value || grantStorageItemSaving.value) return;

  grantStorageItemSaving.value = true;
  error.value = null;
  try {
    await constantPartiesApi.createGrant(partyId.value, {
      item_id: payload.itemId,
      received_by_character_id: payload.characterId,
      granted_by_character_id: myCharacterId.value,
      quantity: payload.quantity,
      reason: payload.reason,
    });
    grantStorageItemDialogOpen.value = false;
    invalidateStorageLogs();
    await loadStorage();
    if (selectedHistoryCharacterId.value === payload.characterId) {
      await showCharacterHistory(
        payload.characterId,
        selectedHistoryCharacterName.value,
      );
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось выдать предмет.';
  } finally {
    grantStorageItemSaving.value = false;
  }
}

function formatHistoryDate(value?: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('ru-RU');
}

function formatDate(value?: string | null) {
  if (!value) return '';
  return new Date(value).toLocaleString('ru-RU');
}

onMounted(() => {
  if (constantPartyChatEnabled) {
    document.addEventListener('visibilitychange', onChatVisibilityChanged);
  }
  void load();
});

onUnmounted(() => {
  if (inviteSearchTimer !== null) clearTimeout(inviteSearchTimer);
  inviteSearchRequestId++;
  if (constantPartyChatEnabled) {
    document.removeEventListener('visibilitychange', onChatVisibilityChanged);
  }
});

watch(activeTab, (tab) => {
  if (tab === 'logs' && storageLogs.value.length === 0) {
    void loadStorageLogs(1);
  }
  if (tab === 'chat') {
    void acknowledgeIncomingMessages(true);
  }
});

watch(
  [storageLogsDateFrom, storageLogsDateTo, storageLogsSort],
  () => {
    if (activeTab.value === 'logs') {
      void loadStorageLogs(1);
    }
  },
);

watch(
  [historySearch, historyDateFrom, historyDateTo],
  () => {
    visibleGrantCount.value = 5;
  },
);

watch(inviteQuery, () => {
  inviteSearchRequestId++;
  inviteCandidates.value = [];
  if (!inviteDialogOpen.value) return;
  if (inviteSearchTimer !== null) {
    clearTimeout(inviteSearchTimer);
  }
  searchingInviteCandidates.value = inviteQuery.value.trim().length >= 2;
  if (!searchingInviteCandidates.value) return;
  inviteSearchTimer = setTimeout(() => {
    void searchInviteCandidates();
  }, 300);
});
</script>

<template>
  <JournalFeed aria-label="Постоянная группа">
    <RouterLink
      :to="{ name: 'my-constant-parties' }"
      class="inline-flex min-h-9 items-center gap-2 justify-self-start rounded text-sm font-medium text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
      Мои КП
    </RouterLink>
    <div v-if="loading" role="status" class="grid gap-4">
      <span class="sr-only">Загрузка КП…</span>
      <Skeleton class="h-12 w-1/2 rounded-lg" />
      <Skeleton class="h-56 rounded-2xl" />
    </div>
    <template v-else-if="party">
      <header class="flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0">
          <h1 class="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-3xl">{{ party.name }}</h1>
          <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span v-if="party.server || party.localization" class="inline-flex min-w-0 items-center gap-1.5">
              <MapPin class="size-4 shrink-0" aria-hidden="true" />
              <span class="wrap-anywhere">{{ [party.localization?.name, party.server?.name].filter(Boolean).join(' · ') }}</span>
            </span>
            <span v-if="party.leader?.name" class="inline-flex min-w-0 items-center gap-1.5">
              <Crown class="size-4 shrink-0" aria-hidden="true" />
              <span class="wrap-anywhere">Лидер · {{ party.leader.name }}</span>
            </span>
          </div>
        </div>
        <Button
          v-if="isCurrentUserLeader || myMember?.role === 'member'"
          variant="outline"
          size="sm"
          class="rounded-lg text-destructive hover:text-destructive"
          :disabled="memberActionLoading || dissolvePartyLoading"
          @click="isCurrentUserLeader ? (dissolvePartyDialogOpen = true) : (leavePartyDialogOpen = true)"
        >
          <component :is="isCurrentUserLeader ? Trash2 : LogOut" aria-hidden="true" />
          {{ isCurrentUserLeader ? 'Распустить КП' : 'Покинуть КП' }}
        </Button>
      </header>
      <HistoryRetentionNote kind="parties" />

      <p v-if="error && !dialogOpen" role="alert" class="rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm">
        {{ error }}
      </p>

      <TabsRoot v-model="activeTab" class="grid min-w-0 gap-4">
        <TabsList
          aria-label="Разделы КП"
          class="grid gap-1 rounded-xl border bg-card p-1.5 sm:flex sm:flex-wrap"
          :class="tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'"
        >
          <TabsTrigger
            v-for="tab in tabs"
            :key="tab.value"
            :value="tab.value"
            class="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-2 text-sm sm:px-3 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-ring data-[state=active]:bg-muted data-[state=active]:text-foreground"
          >
            <component :is="tab.icon" class="size-4 shrink-0" :class="{ 'max-sm:hidden': tabs.length === 3 }" aria-hidden="true" />
            {{ tab.label }}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="members" class="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(15rem,0.8fr)_minmax(0,1.7fr)]">
          <PartyRoster
            v-model:filter="rosterFilter"
            :characters="filteredRosterCharacters"
            :selected-key="selectedRosterCharacter?.key"
            :can-invite="canManageStorage"
            :can-create-shadow="isCurrentUserLeader"
            @create-shadow="createShadowOpen = true"
            @invite="setInviteDialogOpen(true)"
            @select="selectRosterCharacter"
          />
          <div v-if="selectedRosterCharacter" class="grid min-w-0 gap-5">
            <Card class="flex min-w-0 items-center gap-3 rounded-2xl p-4 shadow-none">
              <Avatar
                :src="storageImageUrl(selectedRosterCharacter.avatarUrl)"
                :fallback="selectedRosterCharacter.name.slice(0, 2).toUpperCase()"
                class="size-12 rounded-xl"
                fallback-class="rounded-xl font-semibold"
                aria-hidden="true"
              />
              <div class="min-w-0 flex-1">
                <h2 class="font-semibold wrap-anywhere">{{ selectedRosterCharacter.name }}</h2>
                <div v-if="selectedRosterCharacter.isActive" class="mt-1 flex flex-wrap gap-1.5">
                  <Badge variant="outline" class="rounded-full">{{ selectedRosterCharacter.role === 'leader' ? 'Лидер' : 'Участник' }}</Badge>
                  <Badge v-if="selectedRosterCharacter.isShadow" variant="outline">Без аккаунта</Badge>
                  <template v-if="selectedRosterCharacter.shadowGuildId">
                    <RouterLink
                      v-if="auth.user?.guild_ids?.includes(selectedRosterCharacter.shadowGuildId)"
                      class="text-sm underline underline-offset-2"
                      :to="{
                        name: 'guild-roster-member',
                        params: { id: selectedRosterCharacter.shadowGuildId, characterId: selectedRosterCharacter.characterId },
                      }"
                    >
                      Карточка в гильдии
                    </RouterLink>
                    <span v-else class="text-sm text-muted-foreground">Привязка через гильдию</span>
                  </template>
                  <span
                    v-if="selectedRosterCharacter.shadowPartyId && selectedRosterCharacter.shadowPartyId !== party.id"
                    class="text-sm text-muted-foreground"
                  >
                    Привязка через другую КП
                  </span>
                  <span v-if="selectedRosterCharacter.joinedAt" class="text-sm text-muted-foreground">
                    В КП с {{ formatHistoryDate(selectedRosterCharacter.joinedAt) }}
                  </span>
                  <Badge v-if="selectedRosterCharacter.canManageStorage" variant="outline" class="rounded-full">
                    Управление хранилищем
                  </Badge>
                </div>
                <p v-else class="mt-1 text-sm text-muted-foreground">
                  Неактивен · вышел {{ formatHistoryDate(selectedRosterCharacter.leftAt) }}
                </p>
              </div>
              <DropdownMenu
                v-if="
                  isCurrentUserLeader
                  && selectedRosterCharacter.isActive
                  && selectedRosterCharacter.role !== 'leader'
                  && selectedRosterCharacter.memberId !== null
                "
              >
                <DropdownMenuTrigger as-child>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    class="shrink-0"
                    :disabled="memberActionLoading"
                    title="Управление участником"
                    aria-label="Управление участником"
                  >
                    <MoreHorizontal class="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  class="reading-theme w-64"
                >
                  <DropdownMenuItem
                    v-if="selectedRosterCharacter.isShadow && selectedRosterCharacter.shadowPartyId === party.id"
                    @select="linkShadow = selectedRosterCharacter"
                  >
                    Привязать к игроку
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    v-if="!selectedRosterCharacter.isShadow"
                    class="gap-2"
                    @select="openTransferLeadershipDialog(selectedRosterCharacter)"
                  >
                    <Crown class="size-4 text-amber-600" />
                    Передать лидерство
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    v-if="!selectedRosterCharacter.isShadow"
                    class="gap-2"
                    @select="
                      toggleStorageRight(
                        selectedRosterCharacter.memberId!,
                        !selectedRosterCharacter.canManageStorage,
                      )
                    "
                  >
                    <KeyRound class="size-4 text-emerald-600" />
                    {{
                      selectedRosterCharacter.canManageStorage
                        ? 'Запретить управление хранилищем'
                        : 'Разрешить управление хранилищем'
                    }}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator v-if="!selectedRosterCharacter.isShadow || selectedRosterCharacter.shadowPartyId === party.id" />
                  <DropdownMenuItem
                    class="gap-2 text-destructive focus:text-destructive"
                    @select="openRemoveMemberDialog(selectedRosterCharacter)"
                  >
                    <UserMinus class="size-4" />
                    Исключить из КП
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </Card>
            <PartyGrantHistory
              v-model:search="historySearch"
              v-model:range="historyDateRange"
              :grants="visibleCharacterGrants"
              :filtered-count="filteredCharacterGrants.length"
              :quantity="totalCharacterGrantQuantity"
              :loading="loadingCharacterGrants"
              @more="visibleGrantCount += 5"
            />
          </div>
        </TabsContent>

        <TabsContent value="storage" class="grid min-w-0 gap-4">
          <header class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="flex items-baseline gap-2 text-lg font-semibold">
              Предметы
              <span class="text-sm font-medium text-muted-foreground">{{ storageItems.length }}</span>
            </h2>
            <div v-if="canManageStorage" class="flex flex-wrap gap-2">
              <Button variant="outline" @click="addStorageItemDialogOpen = true">
                <PackagePlus aria-hidden="true" />
                Добавить предмет
              </Button>
              <Button
                :disabled="!storageItems.length || !members.length"
                @click="grantStorageItemDialogOpen = true"
              >
                <Gift aria-hidden="true" />
                Выдать предмет
              </Button>
            </div>
          </header>
          <ul v-if="storageItems.length" class="grid min-w-0 gap-3 md:grid-cols-2">
            <li v-for="item in storageItems" :key="item.id" class="min-w-0">
              <Card class="flex h-full items-start gap-3 rounded-2xl p-4 shadow-none">
                <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-muted/65">
                  <Package class="size-5 text-muted-foreground" aria-hidden="true" />
                </span>
                <div class="min-w-0 flex-1">
                  <h3 class="font-semibold wrap-anywhere">{{ item.name }}</h3>
                  <p v-if="item.description" class="mt-1 text-sm text-muted-foreground wrap-anywhere">{{ item.description }}</p>
                  <p class="mt-2 text-xs text-muted-foreground">
                    Остаток: {{ item.quantity ?? 'без ограничения' }} · Выдач за год: {{ item.grants_count ?? 0 }}
                  </p>
                </div>
                <Button
                  v-if="canManageStorage"
                  variant="ghost"
                  size="icon"
                  :aria-label="'Редактировать предмет «' + item.name + '»'"
                  title="Редактировать предмет"
                  @click="openStorageItemEditor(item)"
                >
                  <Pencil aria-hidden="true" />
                </Button>
              </Card>
            </li>
          </ul>
          <Card v-else class="rounded-2xl p-7 text-center text-sm text-muted-foreground shadow-none">
            В хранилище пока нет предметов.
          </Card>
        </TabsContent>

        <TabsContent v-if="canManageStorage" value="invitations" class="grid min-w-0 gap-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="text-lg font-semibold">Приглашения</h2>
            <Button
              variant="outlinePrimary"
              class="min-h-10 rounded-lg px-3"
              @click="setInviteDialogOpen(true)"
            >
              <MailPlus aria-hidden="true" />
              Пригласить
            </Button>
          </div>
          <Card class="min-w-0 rounded-2xl shadow-none">
            <div class="flex flex-wrap items-center gap-2 border-b px-4 py-3">
              <Label for="party-invite-status">Статус</Label>
              <Select id="party-invite-status" v-model="invitationStatusFilter" :options="invitationStatusOptions" trigger-class="w-48" content-class="reading-theme" />
            </div>
            <ul v-if="filteredInvitations.length" class="divide-y">
              <li v-for="invitation in filteredInvitations" :key="invitation.id" class="flex flex-wrap items-start justify-between gap-2 p-4">
                <div class="min-w-0">
                  <h3 class="text-sm font-semibold wrap-anywhere">{{ invitation.invited_character?.name || 'Персонаж' }}</h3>
                  <p v-if="invitation.created_at" class="mt-1 text-xs text-muted-foreground">{{ formatDate(invitation.created_at) }}</p>
                  <blockquote v-if="invitation.message" class="mt-2 border-l-2 pl-3 text-sm whitespace-pre-wrap wrap-anywhere">{{ invitation.message }}</blockquote>
                </div>
                <Badge variant="outline" class="rounded-full" :class="invitationStatusClass(invitation.status)">
                  {{ invitationStatusLabel(invitation.status) }}
                </Badge>
              </li>
            </ul>
            <p v-else class="px-4 py-7 text-center text-sm text-muted-foreground">
              {{ invitations.length ? 'Приглашений с выбранным статусом нет.' : 'Приглашений пока нет.' }}
            </p>
          </Card>
        </TabsContent>

        <TabsContent value="logs" class="min-w-0">
          <StorageLogsTab
            v-model:date-range="storageLogsDateRange"
            v-model:sort="storageLogsSort"
            :logs="storageLogs"
            :loading="storageLogsLoading"
            :current-page="storageLogsPage"
            :last-page="storageLogsLastPage"
            @page-change="loadStorageLogs"
          />
        </TabsContent>
        <TabsContent v-if="constantPartyChatEnabled" value="chat" class="min-w-0">
          <HistoryRetentionNote kind="partyChat" class="mb-3" />
          <ConstantPartyChatTab
            v-model:draft="chatBody"
            :messages="messages"
            :current-character-id="myCharacterId"
            :online-characters="chatOnlineCharacters"
            :socket-connected="chatSocketConnected"
            :socket-authenticated="chatSocketAuthenticated"
            :loading="chatLoading"
            :sending="chatSending"
            @send="sendMessage"
          />
        </TabsContent>
      </TabsRoot>

      <CreatePartyShadowDialog
        v-if="createShadowOpen && isCurrentUserLeader"
        :party="party"
        @close="createShadowOpen = false"
        @created="shadowCreated"
      />
      <LinkPartyShadowDialog
        v-if="linkShadow && isCurrentUserLeader"
        :party="party"
        :shadow="linkShadow"
        @close="linkShadow = null"
      />
      <InviteCharacterDialog
        :open="inviteDialogOpen"
        :query="inviteQuery"
        :message="inviteMessage"
        :candidates="inviteCandidates"
        :searching="searchingInviteCandidates"
        :inviting-character-id="invitingCharacterId"
        :server-name="party.server?.name"
        :error="error"
        @update:open="setInviteDialogOpen"
        @update:query="inviteQuery = $event"
        @update:message="inviteMessage = $event"
        @invite="invite"
      />
      <StorageItemDialog
        v-if="addStorageItemDialogOpen || editingStorageItem"
        :item="editingStorageItem"
        :saving="addStorageItemSaving || storageItemSaving"
        :error="error"
        @close="closeItemDialog"
        @save="editingStorageItem ? saveStorageItem($event) : addStorageItem($event)"
      />
      <GrantStorageItemDialog
        v-model:open="grantStorageItemDialogOpen"
        :saving="grantStorageItemSaving"
        :items="storageItems"
        :members="members"
        :error="error"
        @save="grantItem"
      />
      <ConfirmDialog
        class="reading-theme"
        :open="transferLeadershipTarget !== null"
        title="Передать лидерство?"
        :description="
          transferLeadershipTarget
            ? `Персонаж «${transferLeadershipTarget.name}» станет лидером КП. Вы станете обычным участником без доступа к управлению хранилищем.`
            : ''
        "
        confirm-label="Передать"
        confirm-variant="default"
        :loading="memberActionLoading"
        @update:open="
          (open) => {
            if (!open) transferLeadershipTarget = null;
          }
        "
        @confirm="confirmTransferLeadership"
      >
        <template v-if="error" #description><span role="alert" class="text-destructive">{{ error }}</span></template>
      </ConfirmDialog>

      <ConfirmDialog
        class="reading-theme"
        :open="removeMemberTarget !== null"
        title="Исключить персонажа из КП?"
        :description="
          removeMemberTarget
            ? `Персонаж «${removeMemberTarget.name}» будет исключён из КП. Его выдачи хранятся в истории 1 год со дня записи.`
            : ''
        "
        confirm-label="Исключить"
        confirm-variant="destructive"
        :loading="memberActionLoading"
        @update:open="
          (open) => {
            if (!open) removeMemberTarget = null;
          }
        "
        @confirm="confirmRemoveMember"
      >
        <template v-if="error" #description><span role="alert" class="text-destructive">{{ error }}</span></template>
      </ConfirmDialog>

      <ConfirmDialog
        class="reading-theme"
        v-model:open="leavePartyDialogOpen"
        title="Покинуть КП?"
        description="Вы покинете состав КП. Ваши выдачи хранятся в истории 1 год со дня записи."
        confirm-label="Покинуть"
        confirm-variant="destructive"
        :loading="memberActionLoading"
        @confirm="confirmLeaveParty"
      >
        <template v-if="error" #description><span role="alert" class="text-destructive">{{ error }}</span></template>
      </ConfirmDialog>

      <ConfirmDialog
        class="reading-theme"
        v-model:open="dissolvePartyDialogOpen"
        title="Распустить КП?"
        confirm-label="Распустить навсегда"
        confirm-variant="destructive"
        :loading="dissolvePartyLoading"
        @confirm="confirmDissolveParty"
      >
        <template #description>
          <span class="grid gap-3">
            <span v-if="error" role="alert" class="text-destructive">{{ error }}</span>
            <span>
              КП «{{ party.name }}» будет распущена, а все участники получат уведомление.
            </span>
            <span>
              Будут навсегда удалены состав и бывшие участники, приглашения, чат, все предметы и остатки хранилища, история выдач и журнал действий.
            </span>
            <span class="font-medium text-destructive">
              Это действие нельзя отменить, а данные невозможно восстановить.
            </span>
          </span>
        </template>
      </ConfirmDialog>
    </template>
    <Card v-else class="grid justify-items-start gap-3 rounded-2xl p-5 shadow-none">
      <p role="alert" class="text-sm">{{ error || 'КП не найдена.' }}</p>
      <Button v-if="siteContext.game" variant="outline" size="sm" @click="load">Повторить</Button>
      <Button v-else as-child variant="outline"><RouterLink :to="{ name: 'games' }">Выбрать игру</RouterLink></Button>
    </Card>
  </JournalFeed>
</template>
