<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

it('keeps production exception details out of JSON and HTML even when APP_DEBUG is enabled', function () {
    $server = $_SERVER;
    try {
        $_SERVER['APP_ENV'] = 'production';
        $_SERVER['APP_DEBUG'] = 'true';
        $this->refreshApplication();
    } finally {
        $_SERVER = $server;
    }

    expect(app()->environment())->toBe('production')
        ->and(config('app.debug'))->toBeFalse();

    Route::get('/api/error-response-test', static function (): never {
        throw new RuntimeException('private exception detail');
    });
    Route::post('/api/error-response-test', static fn (Request $request): array => $request->validate([
        'title' => ['required', 'string'],
    ]));

    $this->getJson('/api/error-response-test')
        ->assertInternalServerError()
        ->assertExactJson(['message' => 'Server Error']);
    $this->get('/api/error-response-test')
        ->assertInternalServerError()
        ->assertDontSee('private exception detail')
        ->assertDontSee(base_path())
        ->assertDontSee('RuntimeException');
    $this->postJson('/api/error-response-test')
        ->assertUnprocessable()
        ->assertJsonValidationErrors('title')
        ->assertJsonMissingPath('trace');
});
