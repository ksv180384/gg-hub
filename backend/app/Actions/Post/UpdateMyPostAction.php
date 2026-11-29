<?php

namespace App\Actions\Post;

use App\Actions\Notification\CreatePostPendingGuildModerationNotificationAction;
use App\Actions\Notification\SendPostOrCommentNotificationAction;
use App\Http\Requests\Post\UpdatePostRequest;
use App\Services\Notifications\GuildLinkBuilder;
use Domains\Guild\Models\Guild;
use Domains\Post\Actions\ApplyPostModerationRulesAction;
use Domains\Post\Actions\BuildPostDataFromRequestAction;
use Domains\Post\Actions\BuildPostPreviewAction;
use Domains\Post\Actions\SyncPostBodyImagesAction;
use Domains\Post\Actions\UpdatePostAction;
use Domains\Post\Enums\PostStatus;
use Domains\Post\Models\Post;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Stevebauman\Purify\Facades\Purify;

class UpdateMyPostAction
{
    public function __construct(
        private UpdatePostAction $updatePostAction,
        private BuildPostDataFromRequestAction $buildPostDataFromRequestAction,
        private ApplyPostModerationRulesAction $applyPostModerationRulesAction,
        private SyncPostBodyImagesAction $syncPostBodyImagesAction,
        private CreatePostPendingGuildModerationNotificationAction $createPostPendingGuildModerationNotificationAction,
        private SendPostOrCommentNotificationAction $sendPostOrCommentNotificationAction,
        private GuildLinkBuilder $linkBuilder,
    ) {}

    public function __invoke(UpdatePostRequest $request, Post $post): Post
    {
        $user = $request->user();

        return DB::transaction(function () use ($request, $user, $post) {
            $post = Post::query()->lockForUpdate()->findOrFail($post->id);
            abort_if($post->status_global === PostStatus::Blocked->value && $post->status_guild === PostStatus::Blocked->value, 403);
            $previousStatusGuild = $post->status_guild;
            $data = ($this->buildPostDataFromRequestAction)($request);

            $createdFiles = [];

            try {
                $sync = ($this->syncPostBodyImagesAction)($post, $data['body']);
                $createdFiles = $sync['created'] ?? [];

                $data['body'] = Purify::config('guild_rich_text')->clean($sync['html'] ?? '');
                $data['preview'] = app(BuildPostPreviewAction::class)($data['body']);
                $result = ($this->applyPostModerationRulesAction)($data, $user, $post);
                $post = ($this->updatePostAction)($post, $result['data']);
            } catch (\Throwable $e) {
                foreach ($createdFiles as $path) {
                    if (is_string($path) && $path !== '') {
                        Storage::disk('public')->delete($path);
                    }
                }
                throw $e;
            }

            $this->sendPostOrCommentNotificationAction->postUpdated($post);

            $wasAlreadyPending = $previousStatusGuild === 'pending';
            if (($result['notify_guild_id'] ?? null) !== null && ! $wasAlreadyPending) {
                $guild = Guild::query()->find($result['notify_guild_id']);
                if ($guild) {
                    $link = $this->linkBuilder->postPath($guild, (int) $post->id);
                    ($this->createPostPendingGuildModerationNotificationAction)($guild, $post, $link);
                }
            }

            return $post;
        });
    }
}
