<?php

namespace App\Http\Requests\Guild;

use Illuminate\Foundation\Http\FormRequest;

final class ConfirmGuildAdmissionRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'shadow_character_id' => ['nullable', 'integer', 'min:1'],
            'resolutions' => ['sometimes', 'array'],
            'resolutions.*' => ['in:target,shadow'],
            'conflicts_version' => ['nullable', 'string', 'size:64'],
        ];
    }
}
