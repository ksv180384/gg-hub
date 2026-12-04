<?php

use Domains\Access\Models\PermissionGroup;
use Domains\User\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;

uses(RefreshDatabase::class);

beforeEach(function () {
    config(['app.domains' => ['gg-hub.test']]);
});

it('counts explicit cookie choices per day without storing visitor details', function () {
    $this->travelTo(Carbon::parse('2026-12-01 12:00:00'));
    $this->withHeader('User-Agent', 'Test browser');
    foreach (['necessary', 'analytics', 'necessary'] as $choice) {
        $this->postJson('/api/v1/landing/cookie-clicks', [
            'choice' => $choice,
            'cookie_allow_all_clicks' => 999,
        ])->assertNoContent()->assertCookieMissing(config('session.cookie'));
    }

    $this->travel(1)->days();
    $this->postJson('/api/v1/landing/cookie-clicks', ['choice' => 'analytics'])->assertNoContent();
    $this->assertDatabaseCount('landing_cta_clicks', 2);
    $this->assertDatabaseHas('landing_cta_clicks', [
        'cookie_click_date' => '2026-12-01',
        'cookie_necessary_clicks' => 2,
        'cookie_allow_all_clicks' => 1,
        'user_agent' => null,
        'ip_address' => null,
    ]);
    $this->assertDatabaseHas('landing_cta_clicks', [
        'cookie_click_date' => '2026-12-02',
        'cookie_necessary_clicks' => 0,
        'cookie_allow_all_clicks' => 1,
        'user_agent' => null,
        'ip_address' => null,
    ]);
});

it('rejects invalid cookie choices without counting a click', function (array $payload) {
    $this->postJson('/api/v1/landing/cookie-clicks', $payload)
        ->assertUnprocessable()
        ->assertJsonValidationErrors('choice');
    $this->assertDatabaseCount('landing_cta_clicks', 0);
})->with([
    'missing' => [[]],
    'unknown' => [['choice' => 'start_free']],
    'multiple' => [['choice' => ['necessary', 'analytics']]],
]);

it('limits cookie clicks without exhausting the registration click limit', function () {
    foreach (range(1, 60) as $click) {
        $this->postJson('/api/v1/landing/cookie-clicks', ['choice' => 'necessary'])->assertNoContent();
    }

    $this->postJson('/api/v1/landing/cookie-clicks', ['choice' => 'necessary'])->assertTooManyRequests();
    $this->assertDatabaseHas('landing_cta_clicks', ['cookie_necessary_clicks' => 60]);
    $this->postJson('/api/v1/landing/cta-clicks', ['button' => 'start_free'])->assertCreated();
});

it('shows cookie totals independently of registration clicks to administrators', function () {
    $url = 'http://admin.gg-hub.test/api/v1/admin/landing-cta-clicks/stats';
    $this->getJson($url)->assertUnauthorized();
    $user = User::factory()->create();
    $this->actingAs($user)->getJson($url)->assertForbidden();
    $group = PermissionGroup::create(['name' => 'Администрирование']);
    $permission = $group->permissions()->create(['name' => 'Администрирование', 'slug' => 'admnistrirovanie']);
    $user->directPermissions()->attach($permission);
    $this->actingAs($user->fresh())->getJson('http://gg-hub.test/api/v1/admin/landing-cta-clicks/stats')
        ->assertForbidden();
    $this->getJson($url)->assertOk()
        ->assertJsonPath('data.total', 0)
        ->assertJsonPath('data.cookie_necessary_clicks', 0)
        ->assertJsonPath('data.cookie_allow_all_clicks', 0)
        ->assertJsonPath('data.last_click_at', null);

    $this->postJson('/api/v1/landing/cta-clicks', ['button' => 'start_free'])->assertCreated();
    $registration = $this->postJson('/api/v1/landing/cta-clicks', ['button' => 'create_account'])->assertCreated();
    $this->assertDatabaseHas('landing_cta_clicks', [
        'button' => 'create_account',
        'cookie_click_date' => null,
        'cookie_necessary_clicks' => 0,
        'cookie_allow_all_clicks' => 0,
    ]);
    $this->travel(1)->days();
    $this->postJson('/api/v1/landing/cookie-clicks', ['choice' => 'analytics'])->assertNoContent();
    $this->travel(1)->days();
    $this->postJson('/api/v1/landing/cookie-clicks', ['choice' => 'analytics'])->assertNoContent();
    $this->postJson('/api/v1/landing/cookie-clicks', ['choice' => 'necessary'])->assertNoContent();

    $this->getJson($url)->assertOk()->assertExactJson(['data' => [
        'total' => 2,
        'start_free' => 1,
        'create_account' => 1,
        'cookie_necessary_clicks' => 1,
        'cookie_allow_all_clicks' => 2,
        'last_click_at' => $registration->json('data.created_at'),
    ]]);
});
