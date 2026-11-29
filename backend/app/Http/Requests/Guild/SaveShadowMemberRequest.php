<?php

namespace App\Http\Requests\Guild;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class SaveShadowMemberRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'allow_duplicate' => ['sometimes', 'boolean'],
            'game_class_ids' => ['sometimes', 'array'],
            'game_class_ids.*' => ['integer', 'distinct'],
            'guild_tag_ids' => ['sometimes', 'array'],
            'guild_tag_ids.*' => ['integer', 'distinct'],
        ];
    }
}
