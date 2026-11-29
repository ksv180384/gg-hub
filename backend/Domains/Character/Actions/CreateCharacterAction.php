<?php

namespace Domains\Character\Actions;

use App\Actions\Character\HandleFirstCharacterCreatedAction;
use App\Repositories\Eloquent\EloquentCharacterRepository;
use App\Services\CharacterAvatarService;
use Domains\Character\Models\Character;
use Domains\Game\Models\Server;
use Domains\User\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

class CreateCharacterAction
{
    public function __construct(
        private EloquentCharacterRepository $characterRepository,
        private CharacterAvatarService $characterAvatarService,
        private HandleFirstCharacterCreatedAction $handleFirstCharacterCreatedAction,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function __invoke(User $user, array $data, ?UploadedFile $avatar = null): Character
    {
        return DB::transaction(function () use ($user, $data, $avatar) {
            User::query()->whereKey($user->id)->lockForUpdate()->firstOrFail(['id']);
            Server::lockForCharacterWrite([(int) $data['server_id']]);

            return $this->create($user, $data, $avatar);
        });
    }

    private function create(User $user, array $data, ?UploadedFile $avatar): Character
    {
        $data['user_id'] = $user->id;
        $gameId = (int) ($data['game_id'] ?? 0);
        $gameClassIds = $data['game_class_ids'] ?? [];
        $tagIds = $data['tag_ids'] ?? [];
        unset($data['avatar'], $data['game_class_ids'], $data['tag_ids']);
        if (isset($data['use_profile_avatar'])) {
            $data['use_profile_avatar'] = (bool) $data['use_profile_avatar'];
        }
        $character = $this->characterRepository->create($data);
        $character->gameClasses()->sync(is_array($gameClassIds) ? $gameClassIds : []);
        $character->tags()->sync(is_array($tagIds) ? array_map('intval', $tagIds) : []);
        if ($avatar) {
            $avatarDir = $this->characterAvatarService->storeAvatar($avatar, $character->id);
            DB::afterRollBack(fn () => $this->characterAvatarService->deleteAvatar($avatarDir));
            $this->characterRepository->update($character, ['avatar' => $avatarDir]);
            $character->avatar = $avatarDir;
        }
        $countInGame = Character::query()
            ->where('user_id', $user->id)
            ->where('game_id', $gameId)
            ->count();
        if ($countInGame === 1) {
            $this->characterRepository->update($character, ['is_main' => true]);
            $character->is_main = true;
        }
        $character->load(['game', 'localization', 'server', 'gameClasses', 'tags.createdByUser']);

        DB::afterCommit(fn () => ($this->handleFirstCharacterCreatedAction)($character));

        return $character;
    }
}
