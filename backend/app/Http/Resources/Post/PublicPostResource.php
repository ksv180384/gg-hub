<?php

namespace App\Http\Resources\Post;

use Illuminate\Http\Request;

class PublicPostResource extends PublicPostListResource
{
    public function toArray(Request $request): array
    {
        return parent::toArray($request) + [
            'body' => $this->body,
            'is_hidden' => $this->is_hidden,
            'character_id' => $this->is_anonymous || $this->is_global_as_guild ? null : $this->character_id,
        ];
    }
}
