<?php

namespace App\Http\Requests\Guild;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class IssueShadowClaimLinkRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'conflicts_version' => ['sometimes', 'string', 'size:64'],
            'resolutions' => ['sometimes', 'array'],
            'resolutions.*' => [Rule::in(['shadow', 'target'])],
        ];
    }
}
