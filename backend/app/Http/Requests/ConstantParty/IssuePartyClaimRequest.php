<?php

namespace App\Http\Requests\ConstantParty;

use Illuminate\Foundation\Http\FormRequest;

class IssuePartyClaimRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'character_id' => ['nullable', 'integer', 'min:1'],
            'merge_member_id' => ['nullable', 'integer', 'min:1'],
        ];
    }
}
