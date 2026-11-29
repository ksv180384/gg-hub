<?php

namespace Domains\Guild\Actions;

use Domains\Character\Models\Character;
use Domains\Guild\Models\Guild;
use Domains\User\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class ApplyGuildRosterImportAction
{
    public function __construct(
        private PreviewGuildRosterImportAction $preview,
        private SaveShadowGuildMemberAction $save,
        private SyncGuildRosterMemberTagsAction $syncTags,
    ) {}

    public function __invoke(Guild $guild, array $input, User $officer): array
    {
        return DB::transaction(function () use ($guild, $input, $officer) {
            $guild = Guild::query()->lockForUpdate()->findOrFail($guild->id);
            $operation = [
                'guild_id' => $guild->id,
                'user_id' => $officer->id,
                'operation_id' => $input['operation_id'],
            ];
            $hash = hash('sha256', json_encode($input, JSON_THROW_ON_ERROR));
            $prior = DB::table('guild_roster_imports')->where($operation)->first();
            if ($prior) {
                abort_unless(hash_equals($prior->request_hash, $hash), 409, 'Этот импорт уже применён с другим выбором строк.');

                return json_decode($prior->result, true, flags: JSON_THROW_ON_ERROR);
            }

            $preview = ($this->preview)($guild, $input['rows'], $officer);
            abort_unless(hash_equals($preview['revision'], $input['revision']), 409, 'Состав или справочники изменились. Повторите предпросмотр.');
            $choices = collect($input['choices'])->keyBy('line');
            $used = [];
            $counts = ['created' => 0, 'updated' => 0, 'skipped' => 0];
            if ($choices->count() !== count($preview['rows'])) {
                throw ValidationException::withMessages(['choices' => 'Выберите действие для каждой строки.']);
            }

            foreach ($preview['rows'] as $row) {
                $line = $row['line'];
                $choice = $choices->get($line);
                if (($choice['action'] ?? null) === 'skip') {
                    $counts['skipped']++;

                    continue;
                }
                if ($choice === null || $row['status'] === 'error') {
                    throw ValidationException::withMessages(['choices' => "Строка {$line} требует исправления или пропуска."]);
                }
                $values = $row['values'];
                if ($choice['action'] === 'create' && ! $row['has_id']) {
                    ($this->save)($guild, [...$values, 'allow_duplicate' => true]);
                    $counts['created']++;

                    continue;
                }

                $id = (int) ($choice['character_id'] ?? 0);
                $candidate = collect($row['candidates'])->firstWhere('character_id', $id);
                if ($choice['action'] !== 'update' || ! $candidate || isset($used[$id])) {
                    throw ValidationException::withMessages(['choices' => "Строка {$line} содержит недоступную или повторно выбранную карточку."]);
                }
                $used[$id] = true;
                $character = Character::query()->lockForUpdate()->findOrFail($id);
                if ($character->user_id === null) {
                    ($this->save)($guild, [...$values, 'allow_duplicate' => true], $character);
                } elseif ($preview['can_edit_owned_tags'] && isset($values['guild_tag_ids'])) {
                    ($this->syncTags)($guild, $id, $values['guild_tag_ids']);
                } else {
                    $counts['skipped']++;

                    continue;
                }
                $counts['updated']++;
            }

            DB::table('guild_roster_imports')->insert([
                ...$operation,
                'request_hash' => $hash,
                'result' => json_encode($counts, JSON_THROW_ON_ERROR),
                'created_at' => now(),
            ]);

            return $counts;
        }, 3);
    }
}
