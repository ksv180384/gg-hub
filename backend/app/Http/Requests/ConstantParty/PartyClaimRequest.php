<?php

namespace App\Http\Requests\ConstantParty;

use Illuminate\Foundation\Http\FormRequest;

class PartyClaimRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'token' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/D'],
            'version' => [$this->routeIs('party-claim.confirm') ? 'required' : 'sometimes', 'string', 'size:64'],
        ];
    }
}
