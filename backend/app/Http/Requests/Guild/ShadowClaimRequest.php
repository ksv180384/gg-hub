<?php

namespace App\Http\Requests\Guild;

use Illuminate\Foundation\Http\FormRequest;

class ShadowClaimRequest extends FormRequest
{
    public function rules(): array
    {
        $rules = ['token' => ['required', 'regex:/^[0-9a-f]{64}$/D']];
        if ($this->route()->getActionMethod() === 'preview') {
            return $rules;
        }

        $rules['version'] = ['required', 'string', 'size:64'];
        $rules['name'] = ['sometimes', 'nullable', 'string', 'max:255'];
        $rules['game_class_ids'] = ['sometimes', 'array', 'max:255'];
        $rules['game_class_ids.*'] = ['integer', 'distinct', 'min:1'];
        $rules['use_profile_avatar'] = ['sometimes', 'boolean'];
        if ($this->route()->getActionMethod() === 'confirm') {
            $rules['confirmed'] = ['accepted'];
            $rules['operation_id'] = ['required', 'regex:/^[0-9a-f]{32}$/D'];
        }

        return $rules;
    }
}
