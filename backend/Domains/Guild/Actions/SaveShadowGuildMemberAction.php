<?php

namespace Domains\Guild\Actions;

use Domains\Character\Models\Character;
use Domains\Game\Models\GameClass;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildMember;
use Domains\Tag\Models\Tag;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class SaveShadowGuildMemberAction
{
    public function __construct(private SyncGuildRosterMemberTagsAction $syncTags) {}

    public function __invoke(Guild $guild, array $data, ?Character $character = null): Character
    {
        return DB::transaction(function () use ($guild, $data, $character) {
            $guild = Guild::query()->lockForUpdate()->findOrFail($guild->id);
            Server::lockForCharacterWrite([$guild->server_id]);
            if ($character) {
                $character = Character::query()->activeShadowsIn($guild->id)
                    ->lockForUpdate()->findOrFail($character->id);
            }

            $name = trim($data['name'] ?? $character?->name ?? '');
            if ($name === '' || mb_strlen($name) > 255) {
                throw ValidationException::withMessages(['name' => 'Введите ник длиной от 1 до 255 символов.']);
            }
            if ($name !== $character?->name && ! ($data['allow_duplicate'] ?? false)) {
                $match = Character::query()->matchingName($name)
                    ->whereHas('guildMember', fn (Builder $q) => $q->where('guild_id', $guild->id))
                    ->when($character, fn (Builder $q) => $q->whereKeyNot($character->id))
                    ->exists();
                if ($match) {
                    throw ValidationException::withMessages(['allow_duplicate' => 'В составе уже есть участник с таким ником. Подтвердите добавление отдельной карточки.']);
                }
            }

            if (! $character) {
                $character = Character::create([
                    'shadow_guild_id' => $guild->id,
                    'game_id' => $guild->game_id,
                    'localization_id' => $guild->localization_id,
                    'server_id' => $guild->server_id,
                    'name' => $name,
                ]);
                GuildMember::create([
                    'guild_id' => $guild->id,
                    'character_id' => $character->id,
                    'joined_at' => now(),
                ]);
            } else {
                $character->update(['name' => $name]);
            }

            if (isset($data['game_class_ids'])) {
                $classIds = $data['game_class_ids'];
                $count = GameClass::where('game_id', $guild->game_id)->whereKey($classIds)->count();
                if ($count !== count($classIds) || $count > $guild->game->max_classes_per_character) {
                    throw ValidationException::withMessages(['game_class_ids' => 'Проверьте классы и допустимое число классов для игры.']);
                }
                $character->gameClasses()->sync($classIds);
            }
            if (isset($data['guild_tag_ids'])) {
                $tagIds = $data['guild_tag_ids'];
                $count = Tag::query()->notHidden()->whereKey($tagIds)->whereNull('used_by_user_id')
                    ->where(fn (Builder $q) => $q->whereNull('used_by_guild_id')->orWhere('used_by_guild_id', $guild->id))
                    ->count();
                if ($count !== count($tagIds)) {
                    throw ValidationException::withMessages(['guild_tag_ids' => 'Выберите доступные теги гильдии.']);
                }
                ($this->syncTags)($guild, $character->id, $tagIds);
            }

            return $character;
        }, 3);
    }
}
