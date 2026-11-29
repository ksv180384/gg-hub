<?php

namespace App\Http\Requests\Guild;

use Illuminate\Foundation\Http\FormRequest;

class PreviewGuildRosterImportRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'rows' => ['required', 'array', 'list', 'min:1', 'max:500'],
            'rows.*' => ['required', 'array:line,member_id,name,classes,guild_tags,cell_error'],
            'rows.*.line' => ['required', 'integer', 'min:2', 'distinct'],
            'rows.*.name' => ['nullable', 'string', 'max:2048'],
            'rows.*.member_id' => ['nullable', 'string', 'max:255'],
            'rows.*.classes' => ['nullable', 'string', 'max:4096'],
            'rows.*.guild_tags' => ['nullable', 'string', 'max:4096'],
            'rows.*.cell_error' => ['nullable', 'string', 'max:255'],
        ];
    }
}
