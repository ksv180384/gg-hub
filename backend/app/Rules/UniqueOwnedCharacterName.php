<?php

namespace App\Rules;

use Closure;
use Domains\Character\Models\Character;
use Illuminate\Contracts\Validation\ValidationRule;

final class UniqueOwnedCharacterName implements ValidationRule
{
    public function __construct(private int $serverId, private ?int $exceptCharacterId = null) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_string($value)) {
            return;
        }

        $query = Character::query()->where('server_id', $this->serverId)
            ->whereRaw('owned_name = LOWER(TRIM(?))', [$value]);

        if ($this->exceptCharacterId !== null) {
            $query->whereKeyNot($this->exceptCharacterId);
        }
        if ($query->exists()) {
            $fail('На этом сервере уже есть персонаж с таким именем. Выберите другое имя.');
        }
    }
}
