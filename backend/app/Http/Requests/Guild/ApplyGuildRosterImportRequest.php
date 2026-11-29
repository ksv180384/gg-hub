<?php

namespace App\Http\Requests\Guild;

class ApplyGuildRosterImportRequest extends PreviewGuildRosterImportRequest
{
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'operation_id' => ['required', 'uuid'],
            'revision' => ['required', 'string', 'size:64'],
            'choices' => ['required', 'array', 'list', 'max:500'],
            'choices.*' => ['required', 'array:line,action,character_id'],
            'choices.*.line' => ['required', 'integer', 'distinct'],
            'choices.*.action' => ['required', 'in:create,update,skip'],
            'choices.*.character_id' => ['nullable', 'integer', 'min:1'],
        ];
    }
}
