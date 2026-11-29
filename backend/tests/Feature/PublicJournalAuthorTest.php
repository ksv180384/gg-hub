<?php

use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\Guild\Models\Guild;
use Domains\Post\Enums\PostStatus;
use Domains\Post\Models\Post;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('uses the selected author in both public journal responses', function (bool $anonymous, bool $asGuild) {
    app()->setLocale('ru');
    $user = User::factory()->create(['avatar' => 'avatars/personal.jpg']);
    $game = Game::create(['name' => 'Journal game', 'slug' => 'journal-game']);
    $localization = Localization::create(['game_id' => $game->id, 'code' => 'ru', 'name' => 'Russian']);
    $server = Server::create([
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'name' => 'Journal server',
        'slug' => 'journal-server',
    ]);
    $context = [
        'game_id' => $game->id,
        'localization_id' => $localization->id,
        'server_id' => $server->id,
    ];
    $guild = Guild::create($context + ['name' => 'Nomads', 'slug' => 'nomads', 'owner_id' => $user->id]);
    $character = Character::create($context + ['name' => 'Mage', 'user_id' => $user->id]);
    $post = Post::create([
        'user_id' => $user->id,
        'character_id' => $character->id,
        'guild_id' => $guild->id,
        'game_id' => $game->id,
        'title' => 'Гайд (basic) / T3',
        'body' => 'Тактика',
        'is_visible_global' => true,
        'status_global' => PostStatus::Published->value,
        'published_at_global' => now(),
        'is_anonymous' => $anonymous,
        'is_global_as_guild' => $asGuild,
    ]);

    $list = $this->getJson("/api/v1/games/{$game->id}/journal-posts")->assertOk()->json('data.0');
    $detail = $this->getJson("/api/v1/posts/{$post->id}")->assertOk()->json();

    foreach ([$list, $detail] as $item) {
        expect($item['title'])->toBe($post->title)
            ->and($item['author_name'])->toBe(match (true) {
                $anonymous => 'Анонимно',
                $asGuild => $guild->name,
                default => $character->name,
            })
            ->and($item['user_id'])->toBe($anonymous || $asGuild ? null : $user->id)
            ->and($item['guild_id'])->toBe($anonymous ? null : $guild->id);
        if ($anonymous || $asGuild) {
            expect($item['author_avatar_url'])->toBeNull();
        }
    }
    expect($detail['character_id'])->toBe($anonymous || $asGuild ? null : $character->id);
})->with([
    'character' => [false, false],
    'anonymous' => [true, false],
    'guild without a logo' => [false, true],
]);
