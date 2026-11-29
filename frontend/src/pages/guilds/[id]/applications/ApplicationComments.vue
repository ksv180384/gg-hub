<script setup lang="ts">
import { ref, toRef } from 'vue';
import { guildsApi } from '@/shared/api/guildsApi';
import { useGuildApplicationCommentsSocket } from '@/shared/lib/useGuildApplicationCommentsSocket';
import CommentDiscussion from '@/shared/ui/comments/CommentDiscussion.vue';

const props = defineProps<{
  guildId: number;
  applicationId: number;
  standalone?: boolean;
}>();
const discussion = ref<InstanceType<typeof CommentDiscussion> | null>(null);

function load() {
  return guildsApi.getGuildApplicationComments(props.guildId, props.applicationId);
}

function create(body: string, characterId: number, parentId?: number) {
  return guildsApi.createGuildApplicationComment(props.guildId, props.applicationId, body, parentId, characterId);
}

function update(id: number, body: string) {
  return guildsApi.updateGuildApplicationComment(props.guildId, props.applicationId, id, body);
}

function remove(id: number) {
  return guildsApi.deleteGuildApplicationComment(props.guildId, props.applicationId, id);
}

useGuildApplicationCommentsSocket({
  guildId: toRef(props, 'guildId'),
  applicationId: toRef(props, 'applicationId'),
  onChanged: () => discussion.value?.refresh(),
});
</script>

<template>
  <CommentDiscussion
    :key="guildId + '/' + applicationId"
    ref="discussion"
    :load="load"
    :create="create"
    :update="update"
    :remove="remove"
    :standalone="standalone"
  />
</template>
