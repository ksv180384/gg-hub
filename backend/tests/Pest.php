<?php

/*
|--------------------------------------------------------------------------
| Test Case
|--------------------------------------------------------------------------
|
| The closure you provide to your test functions is always bound to a specific PHPUnit test
| case class. By default, that class is "PHPUnit\Framework\TestCase". Of course, you may
| need to change it using the "pest()" function to bind a different classes or traits.
|
*/

pest()->extend(Tests\TestCase::class)
 // ->use(Illuminate\Foundation\Testing\RefreshDatabase::class)
    ->in('Feature');

pest()->extend(Tests\TestCase::class)
    ->in('Unit');

/*
|--------------------------------------------------------------------------
| Expectations
|--------------------------------------------------------------------------
|
| When you're writing tests, you often need to check that values meet certain conditions. The
| "expect()" function gives you access to a set of "expectations" methods that you can use
| to assert different things. Of course, you may extend the Expectation API at any time.
|
*/

expect()->extend('toBeOne', function () {
    return $this->toBe(1);
});

/*
|--------------------------------------------------------------------------
| Functions
|--------------------------------------------------------------------------
|
| While Pest is very powerful out-of-the-box, you may have some testing code specific to your
| project that you don't want to repeat in every file. Here you can also expose helpers as
| global functions to help you to reduce the number of lines of code in your test files.
|
*/

use Domains\Guild\Models\Guild;
use Domains\GuildBank\Models\GuildBankItem;
use Domains\GuildBank\Models\GuildBankItemGrant;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

/** @param list<string> $messages */
function assertTelegramHubMessages(array $messages): void
{
    $requests = Http::recorded(fn (Request $request) => $request->url() === 'https://hub.test/api/notifications');
    expect($requests)->toHaveCount(count($messages));

    foreach ($requests->values() as $index => [$request]) {
        expect(array_keys($request->data()))->toBe(['message']);
        $text = preg_replace('/^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}:\d{2} /', '', $request['message']);
        expect($text)->toBe($messages[$index]);
    }
}

function makeGuildForDkpUnit(bool $dkpEnabled = true): Guild
{
    $guild = new Guild;
    $guild->forceFill(['id' => 1, 'dkp_enabled' => $dkpEnabled]);
    $guild->exists = true;

    return $guild;
}

function makeBankGrantForDkpUnit(int $dkpCharged = 10): GuildBankItemGrant
{
    $grant = new GuildBankItemGrant;
    $grant->forceFill([
        'id' => 99,
        'dkp_charged' => $dkpCharged,
        'received_by_character_id' => 7,
        'guild_bank_item_id' => 3,
        'reason' => 'Raid',
    ]);
    $grant->exists = true;

    return $grant;
}

function makeBankItemForDkpUnit(int $dkpCost = 10): GuildBankItem
{
    $item = new GuildBankItem;
    $item->forceFill(['id' => 2, 'dkp_cost' => $dkpCost]);
    $item->exists = true;

    return $item;
}
