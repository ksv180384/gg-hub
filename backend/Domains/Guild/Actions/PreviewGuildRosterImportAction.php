<?php

namespace Domains\Guild\Actions;

use Domains\Game\Models\GameClass;
use Domains\Guild\Models\Guild;
use Domains\Guild\Models\GuildMember;
use Domains\Tag\Models\Tag;
use Domains\User\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class PreviewGuildRosterImportAction
{
    public function __construct(private GetUserGuildPermissionSlugsAction $permissions) {}

    public function __invoke(Guild $guild, array $rows, User $officer): array
    {
        $canEditTags = ($this->permissions)($officer, $guild)->contains('izmeniat-tegi-polzovatelei-gildii');
        $nameCounts = collect($rows)->countBy(fn (array $row) => $this->key($row['name'] ?? ''));
        $idCounts = collect($rows)->pluck('member_id')->filter()->countBy();
        $members = $guild->members()
            ->where(function (Builder $query) use ($idCounts, $nameCounts) {
                $query->whereIntegerInRaw('id', $idCounts->keys())
                    ->orWhereHas('character', fn (Builder $characters) => $characters
                        ->whereIn(DB::raw('LOWER(TRIM(name))'), $nameCounts->keys()));
            })
            ->with([
                'character.gameClasses',
                'character.characterGuildTags' => fn ($tags) => $tags->wherePivot('guild_id', $guild->id),
            ])
            ->orderBy('id')->get()->keyBy('id');
        $byName = $members->groupBy(fn (GuildMember $m) => $this->key($m->character->name));
        $classes = [];
        foreach (GameClass::query()->where('game_id', $guild->game_id)->get() as $class) {
            foreach (array_filter([$class->name, $class->name_ru]) as $name) {
                $classes[$this->key($name)][$class->id] = $class->id;
            }
        }
        $tags = [];
        foreach (Tag::query()->notHidden()->whereNull('used_by_user_id')
            ->where(fn ($q) => $q->whereNull('used_by_guild_id')->orWhere('used_by_guild_id', $guild->id))
            ->get(['id', 'name']) as $tag) {
            $tags[$this->key($tag->name)][$tag->id] = $tag->id;
        }

        $result = [];
        foreach ($rows as $row) {
            $name = trim($row['name'] ?? '');
            $id = $row['member_id'] ?? '';
            $matches = $id === ''
                ? $byName->get($this->key($name), collect())
                : $members->only([$id]);
            $candidates = $matches->map(fn (GuildMember $m) => [
                'character_id' => $m->character_id,
                'member_id' => $m->id,
                'name' => $m->character->name,
                'is_shadow' => $m->character->user_id === null,
                'class_ids' => $m->character->gameClasses->modelKeys(),
                'tag_ids' => $m->character->characterGuildTags->modelKeys(),
            ])->values()->all();
            $values = ['name' => $name];
            try {
                if (! empty($row['cell_error'])) {
                    throw new InvalidArgumentException($row['cell_error']);
                }
                if ($name === '' || mb_strlen($name) > 255) {
                    throw new InvalidArgumentException('Введите ник длиной от 1 до 255 символов.');
                }
                if ($id !== '' && (! ctype_digit($id) || $matches->isEmpty())) {
                    throw new InvalidArgumentException('ID не найден в активном составе этой гильдии.');
                }
                if (array_key_exists('classes', $row)) {
                    $values['game_class_ids'] = $this->resolveIds($row['classes'] ?? '', $classes, 'Класс');
                    if (count($values['game_class_ids']) > $guild->game->max_classes_per_character) {
                        throw new InvalidArgumentException('Превышено число классов для персонажа в этой игре.');
                    }
                }
                if (array_key_exists('guild_tags', $row)) {
                    $values['guild_tag_ids'] = $this->resolveIds($row['guild_tags'] ?? '', $tags, 'Тег гильдии');
                }
                $duplicate = $id === ''
                    ? $nameCounts[$this->key($name)] > 1
                    : $idCounts[$id] > 1;
                $status = match (true) {
                    $duplicate => 'duplicate',
                    $id !== '' => 'id',
                    $matches->count() > 1 => 'ambiguous',
                    $matches->count() === 1 => 'match',
                    default => 'new',
                };
                $error = null;
            } catch (InvalidArgumentException $exception) {
                $status = 'error';
                $error = $exception->getMessage();
            }

            $result[] = [
                'line' => $row['line'],
                'status' => $status,
                'error' => $error,
                'has_id' => $id !== '',
                'values' => $values,
                'candidates' => $candidates,
            ];
        }

        return [
            'revision' => hash_hmac(
                'sha256',
                json_encode([$guild->id, $officer->id, $canEditTags, $result], JSON_THROW_ON_ERROR),
                config('app.key'),
            ),
            'rows' => $result,
            'can_edit_owned_tags' => $canEditTags,
        ];
    }

    private function resolveIds(string $text, array $catalog, string $label): array
    {
        $ids = [];
        foreach (array_filter(array_map('trim', explode(',', $text)), 'strlen') as $term) {
            $matches = $catalog[$this->key($term)] ?? [];
            if (count($matches) !== 1) {
                throw new InvalidArgumentException("{$label} «{$term}» не найден или неоднозначен.");
            }
            $ids[] = reset($matches);
        }

        return array_values(array_unique($ids));
    }

    private function key(string $name): string
    {
        return mb_strtolower(trim($name));
    }
}
