<?php

namespace App\Http\Requests\ConstantParty;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StorePartyShadowRequest extends FormRequest
{
    public function rules(): array
    {
        $party = $this->route('constant_party');

        return [
            'name' => ['required', 'string', 'max:255'],
            'game_class_ids' => ['sometimes', 'array', 'max:'.$party->game->max_classes_per_character],
            'game_class_ids.*' => ['integer', 'distinct', Rule::exists('game_classes', 'id')->where('game_id', $party->game_id)],
        ];
    }
}
