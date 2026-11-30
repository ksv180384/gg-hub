<?php

namespace App\Http\Requests\Server;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class MergeServersRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user !== null
            && (! $this->has('new_server') || in_array('dobaliat-server', $user->getAllPermissionSlugs(), true));
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'target_server_id' => ['required_without:new_server', 'integer', 'exists:servers,id'],
            'new_server' => ['required_without:target_server_id', 'missing_with:target_server_id', 'array:name,slug'],
            'new_server.name' => ['required_with:new_server', 'string', 'max:255'],
            'new_server.slug' => [
                'bail',
                'required_with:new_server',
                'string',
                'max:255',
                Rule::unique('servers', 'slug')
                    ->where('game_id', $this->route('game')->id)
                    ->where('localization_id', $this->route('localization')->id),
            ],
            'source_server_ids' => ['required', 'array', 'list', $this->has('new_server') ? 'min:2' : 'min:1'],
            'source_server_ids.*' => ['bail', 'required', 'integer', 'distinct', 'exists:servers,id'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'target_server_id' => 'целевой сервер',
            'new_server' => 'новый сервер',
            'new_server.name' => 'название нового сервера',
            'new_server.slug' => 'слаг нового сервера',
            'source_server_ids' => 'исходные серверы',
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'new_server.slug.unique' => 'Сервер с таким слагом уже есть в этой локализации.',
            'source_server_ids.min' => 'Выберите не менее :min исходных серверов.',
        ];
    }
}
