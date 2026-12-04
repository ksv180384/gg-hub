<?php

use App\Services\Notifications\NotificationTextSanitizer;
use Domains\Character\Models\Character;
use Domains\Game\Models\Game;
use Domains\Game\Models\Localization;
use Domains\Game\Models\Server;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;

uses(LazilyRefreshDatabase::class);

it('matches full registered names across accounts and characters without removing parts of other words', function () {
    $account = User::factory()->create(['name' => 'Серый']);
    $game = Game::create(['name' => 'Test', 'slug' => 'test']);
    $locale = Localization::create(['game_id' => $game->id, 'code' => 'ru', 'name' => 'Русский']);
    $server = Server::create(['game_id' => $game->id, 'localization_id' => $locale->id, 'name' => 'Test', 'slug' => 'test']);
    Character::create([
        'name' => 'Серый Волк+',
        'user_id' => $account->id,
        'game_id' => $game->id,
        'server_id' => $server->id,
        'localization_id' => $locale->id,
    ]);

    $cleaner = app(NotificationTextSanitizer::class);
    expect($cleaner->clean('Сбор СЕРЫЙ ВОЛК+ завтра, @серый волк+ в 19:00'))
        ->toBe('Сбор завтра, в 19:00')
        ->and($cleaner->clean('Серый, СерыйЛес и Белосерый / Серый_2'))
        ->toBe(', СерыйЛес и Белосерый / Серый_2')
        ->and($cleaner->clean('Награда @Серый.гость на вечер'))
        ->toBe('Награда на вечер')
        ->and($cleaner->title('серый волк+ @PLAYER', 17))->toBe('№17');
});

it('removes only private spans from free text', function (string $input, string $expected) {
    expect(app(NotificationTextSanitizer::class)->clean($input))->toBe($expected);
})->with([
    'ordinary punctuation and spacing' => ['Клинок  +7: фаза 2/3!', 'Клинок  +7: фаза 2/3!'],
    'safe guild, object and calendar links' => [
        "Тактика https://gg.test/guilds/5/roster\nКалендарь /guilds/5/calendar?date=2026-12-05\nЛот /guilds/5/auction/lots/73",
        "Тактика https://gg.test/guilds/5/roster\nКалендарь /guilds/5/calendar?date=2026-12-05\nЛот /guilds/5/auction/lots/73",
    ],
    'email, handles and Discord mentions' => ['Рейд @Страж player+raid@example.test <@!872> на башню!', 'Рейд на башню!'],
    'preserve other spaces and newlines' => ["Старт  в 19:00 @игрок\nЗатем  лот", "Старт  в 19:00\nЗатем  лот"],
    'profile in ordinary sentence' => ['Сбор на https://game.gg.test/admin/users/51. Второй этап', 'Сбор на. Второй этап'],
    'roster link with a fragment' => ['Добыча /guilds/25/roster/123#stats за неделю', 'Добыча за неделю'],
    'relative character link' => ['План characters/81 вечером', 'План вечером'],
    'bare domain' => ['План gg.test/my-characters/81/edit вечером', 'План вечером'],
    'claim route' => ['Сбор //gg.test/claim-character/42?token=abc сейчас', 'Сбор сейчас'],
    'encoded query ID' => ['Штурм https://gg.test/posts/5?tab=all&amp;character%5Fid=25 завтра', 'Штурм завтра'],
    'fragment with a user ID' => ['Добыча /journal#userId=18 вечером', 'Добыча вечером'],
    'Markdown with a useful label' => ['Прочтите [тактику](/users/22) до боя', 'Прочтите тактику до боя'],
    'Markdown with a personal URL as its label' => ['До [https://gg.test/users/1](/characters/22) боя', 'До боя'],
    'a safe Markdown link' => ['См. [тактику](/posts/22)', 'См. [тактику](/posts/22)'],
    'autolink and email' => ['Встреча <https://gg.test/characters/72> mailto:one@gg.test завтра', 'Встреча завтра'],
    'wrapped contact details' => ['Встреча «@Страж» <dept#2@intranet> завтра', 'Встреча завтра'],
    'query with nested keys' => ['Встреча https://gg.test/?user[id]=123 вечером', 'Встреча вечером'],
    'personal fragment' => ['Встреча https://gg.test/raid#character-72 вечером', 'Встреча вечером'],
    'fully private' => ['@Страж user@server.test /admin/users/7', ''],
]);
