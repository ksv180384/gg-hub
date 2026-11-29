<?php

namespace App\Http\Resources\Post;

use App\Services\GuildLogoService;
use Illuminate\Http\Request;

class PublicPostListResource extends PostListResource
{
    public function toArray(Request $request): array
    {
        $data = parent::toArray($request);
        $data['is_anonymous'] = $this->is_anonymous;

        if ($this->is_anonymous) {
            $data['author_name'] = __('post.anonymous_author');
            $data['author_avatar_url'] = null;
            $data['user_id'] = null;
            $data['guild_id'] = null;
            $data['guild_deleted_at'] = null;
        } elseif ($this->is_global_as_guild) {
            $data['author_name'] = $this->guild?->name;
            $data['author_avatar_url'] = GuildLogoService::urlCard($this->guild?->logo_path);
            $data['user_id'] = null;
        }

        return $data;
    }
}
