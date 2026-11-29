<?php

namespace App\Http\Resources\Character;

use App\Services\CharacterAvatarService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class CharacterEditResource extends CharacterResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $data = parent::toArray($request);
        $user = $request->user();
        if ($user === null || (int) $user->id !== (int) $this->user_id) {
            return $data;
        }

        $path = $this->avatar ? CharacterAvatarService::smallPath($this->avatar) : null;
        $disk = Storage::disk('public');
        $data['own_avatar_url'] = $path !== null && $disk->exists($path) ? $disk->url($path) : null;

        return $data;
    }
}
