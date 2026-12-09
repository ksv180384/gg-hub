<?php

use App\Http\Controllers\Api\AdminCharacterController;
use App\Http\Controllers\Api\AdminGuildApplicationCommentController;
use App\Http\Controllers\Api\AdminLandingCtaClickController;
use App\Http\Controllers\Api\AdminPollController;
use App\Http\Controllers\Api\AdminPostCommentController;
use App\Http\Controllers\Api\AdminPostController;
use App\Http\Controllers\Api\AdminTestingController;
use App\Http\Controllers\Api\AdminUserController;
use App\Http\Controllers\Api\CharacterController;
use App\Http\Controllers\Api\ConstantPartyChatController;
use App\Http\Controllers\Api\ConstantPartyChatSocketAuthController;
use App\Http\Controllers\Api\ConstantPartyController;
use App\Http\Controllers\Api\ConstantPartyShadowController;
use App\Http\Controllers\Api\ConstantPartyStorageController;
use App\Http\Controllers\Api\ContextController;
use App\Http\Controllers\Api\EventController;
use App\Http\Controllers\Api\EventHistoryController;
use App\Http\Controllers\Api\EventHistoryTitleController;
use App\Http\Controllers\Api\FeedbackController;
use App\Http\Controllers\Api\GameClassController;
use App\Http\Controllers\Api\GameController;
use App\Http\Controllers\Api\GlobalJournalController;
use App\Http\Controllers\Api\GlobalPostCommentController;
use App\Http\Controllers\Api\GlobalPostController;
use App\Http\Controllers\Api\GuildActivityLogController;
use App\Http\Controllers\Api\GuildApplicationCommentController;
use App\Http\Controllers\Api\GuildApplicationController;
use App\Http\Controllers\Api\GuildApplicationFormFieldController;
use App\Http\Controllers\Api\GuildAuctionController;
use App\Http\Controllers\Api\GuildBankController;
use App\Http\Controllers\Api\GuildController;
use App\Http\Controllers\Api\GuildDkpController;
use App\Http\Controllers\Api\GuildPollController;
use App\Http\Controllers\Api\GuildPostCommentController;
use App\Http\Controllers\Api\GuildPostController;
use App\Http\Controllers\Api\GuildRoleController;
use App\Http\Controllers\Api\GuildRouletteSocketController;
use App\Http\Controllers\Api\LandingCtaClickController;
use App\Http\Controllers\Api\LocalizationController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\PermissionController;
use App\Http\Controllers\Api\PermissionGroupController;
use App\Http\Controllers\Api\PostController;
use App\Http\Controllers\Api\RaidController;
use App\Http\Controllers\Api\RoleController;
use App\Http\Controllers\Api\ServerController;
use App\Http\Controllers\Api\ShadowGuildMemberController;
use App\Http\Controllers\Api\TagController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\UserRolePermissionController;
use App\Http\Controllers\Auth\EmailVerificationController;
use App\Http\Middleware\EnsureConstantPartyChatEnabled;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Route;

Route::get('/', function (Request $request) {
    return response()->json(['message' => 'ok!!!']);
});

Route::get('/admin', function (Request $request) {
    return response()->json(['message' => 'admin']);
});

Route::get('/php-info', function () {
    return phpinfo();
});

Route::get('/context', [ContextController::class, 'show']);

Route::post('/email/resend-verification', [EmailVerificationController::class, 'resend']);

Route::post('/constant-party-chat/socket-auth', ConstantPartyChatSocketAuthController::class)
    ->middleware([EnsureConstantPartyChatEnabled::class, 'throttle:120,1']);

Route::post('/guild-roulette/socket-auth', [GuildRouletteSocketController::class, 'authenticate'])
    ->middleware('throttle:120,1');
Route::post('/guild-roulette/audit', [GuildRouletteSocketController::class, 'audit'])
    ->middleware('throttle:240,1');

Route::post('/landing/cta-clicks', [LandingCtaClickController::class, 'store'])
    ->middleware('throttle:60,1');

Route::post('/landing/cookie-clicks', [LandingCtaClickController::class, 'storeCookieChoice'])
    ->withoutMiddleware(StartSession::class)
    ->middleware('throttle:60,1,cookie-clicks');

Route::get('/games', [GameController::class, 'index']);
Route::get('/games/catalog', [GameController::class, 'catalog']);
Route::get('/games/{game}', [GameController::class, 'show']);
/** Публичный справочник классов игры (фильтры, формы персонажей; не только админский субдомен). */
Route::get('/games/{game}/game-classes', [GameClassController::class, 'index']);
/** Общий журнал игры (публичная лента «Общие»). */
Route::get('/games/{game}/journal-posts', [GlobalJournalController::class, 'index']);
Route::get('/games/{game}/localizations/{localization}/servers', [ServerController::class, 'index']);
Route::get('/guilds', [GuildController::class, 'index']);
Route::get('/guilds/{guild}', [GuildController::class, 'show']);
Route::get('/guilds/{guild}/application-form', [GuildController::class, 'applicationForm']);
Route::get('/posts/{post}', [GlobalPostController::class, 'show']);
Route::get('/posts/{post}/comments', [GlobalPostCommentController::class, 'index']);

require __DIR__.'/shadow-claims.php';
Route::post('party-claims/{shadow}/preview', [ConstantPartyShadowController::class, 'preview'])
    ->whereNumber('shadow')->middleware('throttle:90,1');
require __DIR__.'/shadow-import.php';

Route::get('/user', [UserController::class, 'show']);

Route::middleware(['auth'])->group(function () {

    Route::post('/feedback', [FeedbackController::class, 'store'])->middleware('throttle:5,1,feedback');

    Route::post('/user', [UserController::class, 'update']);

    Route::get('/user/guilds', [UserController::class, 'guilds']);
    Route::get('/user/polls', [UserController::class, 'polls']);
    Route::get('/user/guild-calendar-events', [UserController::class, 'guildCalendarEvents']);
    Route::get('/user/applications', [UserController::class, 'applications']);
    Route::get('/user/applications/active-count', [UserController::class, 'applicationsActiveCount']);
    Route::get('/user/posts', [PostController::class, 'index']);
    Route::post('/user/posts', [PostController::class, 'store'])->middleware('ensure.not.banned');
    Route::get('/user/posts/{post}', [PostController::class, 'show']);
    Route::match(['put', 'patch'], '/user/posts/{post}', [PostController::class, 'update'])->middleware('ensure.not.banned');

    Route::post('/posts/{post}/comments', [GlobalPostCommentController::class, 'store'])->middleware('ensure.not.banned');
    Route::match(['put', 'patch'], '/posts/{post}/comments/{comment}', [GlobalPostCommentController::class, 'update'])->middleware('ensure.not.banned');
    Route::delete('/posts/{post}/comments/{comment}', [GlobalPostCommentController::class, 'destroy']);
    Route::get('/games/{game}/characters', [CharacterController::class, 'indexForGame']);
    Route::get('/games/{game}/characters/{character}', [CharacterController::class, 'showForGame']);
    Route::get('/characters', [CharacterController::class, 'index']);
    Route::get('/characters/{character}', [CharacterController::class, 'show']);
    Route::post('/characters', [CharacterController::class, 'store']);
    Route::match(['put', 'post'], '/characters/{character}', [CharacterController::class, 'update']);
    Route::delete('/characters/{character}', [CharacterController::class, 'destroy']);

    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::patch('/notifications/{notification}/read', [NotificationController::class, 'markAsRead']);
    Route::delete('/notifications', [NotificationController::class, 'destroyMany']);
    Route::delete('/notifications/{notification}', [NotificationController::class, 'destroy']);

    Route::post('party-claims/{shadow}/confirm', [ConstantPartyShadowController::class, 'confirm'])
        ->whereNumber('shadow')->middleware(['ensure.not.banned', 'throttle:90,1'])->name('party-claim.confirm');
    Route::prefix('constant-parties/{constant_party}/shadow-members')->middleware('ensure.not.banned')->group(function () {
        Route::post('/', [ConstantPartyShadowController::class, 'store']);
        Route::get('candidates', [ConstantPartyShadowController::class, 'candidates']);
        Route::post('{shadow}/link', [ConstantPartyShadowController::class, 'issue'])->whereNumber('shadow');
        Route::delete('{shadow}/link', [ConstantPartyShadowController::class, 'revoke'])->whereNumber('shadow');
    });

    Route::get('/constant-parties', [ConstantPartyController::class, 'index']);
    Route::post('/constant-parties', [ConstantPartyController::class, 'store']);
    Route::get('/constant-parties/{constant_party}', [ConstantPartyController::class, 'show']);
    Route::delete('/constant-parties/{constant_party}', [ConstantPartyController::class, 'destroy']);
    Route::patch('/constant-parties/{constant_party}/members/{member}', [ConstantPartyController::class, 'updateMember']);
    Route::post('/constant-parties/{constant_party}/members/{member}/transfer-leadership', [ConstantPartyController::class, 'transferLeadership']);
    Route::delete('/constant-parties/{constant_party}/members/{member}', [ConstantPartyController::class, 'destroyMember']);
    Route::get('/constant-parties/{constant_party}/invitations', [ConstantPartyController::class, 'invitations']);
    Route::get('/constant-parties/{constant_party}/invitations/candidates', [ConstantPartyController::class, 'inviteCandidates']);
    Route::post('/constant-parties/{constant_party}/invitations', [ConstantPartyController::class, 'invite']);
    Route::post('/constant-parties/invitations/{invitation}/accept', [ConstantPartyController::class, 'acceptInvitation']);
    Route::post('/constant-parties/invitations/{invitation}/decline', [ConstantPartyController::class, 'declineInvitation']);
    Route::post('/constant-parties/{constant_party}/invitations/{invitation}/revoke', [ConstantPartyController::class, 'revokeInvitation']);
    Route::middleware(EnsureConstantPartyChatEnabled::class)->group(function () {
        Route::get('/constant-parties/{constant_party}/chat/messages', [ConstantPartyChatController::class, 'index']);
        Route::post('/constant-parties/{constant_party}/chat/socket-token', [ConstantPartyChatController::class, 'socketToken']);
        Route::post('/constant-parties/{constant_party}/chat/receipts/delivered', [ConstantPartyChatController::class, 'markDelivered']);
        Route::post('/constant-parties/{constant_party}/chat/receipts/read', [ConstantPartyChatController::class, 'markRead']);
        Route::post('/constant-parties/{constant_party}/chat/messages', [ConstantPartyChatController::class, 'store']);
        Route::delete('/constant-parties/{constant_party}/chat/messages/{message}', [ConstantPartyChatController::class, 'destroy']);
    });
    Route::get('/constant-parties/{constant_party}/storage/context', [ConstantPartyStorageController::class, 'context']);
    Route::get('/constant-parties/{constant_party}/storage/tiers', [ConstantPartyStorageController::class, 'tiers']);
    Route::post('/constant-parties/{constant_party}/storage/tiers', [ConstantPartyStorageController::class, 'storeTier']);
    Route::patch('/constant-parties/{constant_party}/storage/tiers/{tier}', [ConstantPartyStorageController::class, 'updateTier']);
    Route::delete('/constant-parties/{constant_party}/storage/tiers/{tier}', [ConstantPartyStorageController::class, 'destroyTier']);
    Route::get('/constant-parties/{constant_party}/storage/logs', [ConstantPartyStorageController::class, 'logs']);
    Route::get('/constant-parties/{constant_party}/storage/items', [ConstantPartyStorageController::class, 'items']);
    Route::post('/constant-parties/{constant_party}/storage/items', [ConstantPartyStorageController::class, 'storeItem']);
    Route::patch('/constant-parties/{constant_party}/storage/items/{item}', [ConstantPartyStorageController::class, 'updateItem']);
    Route::delete('/constant-parties/{constant_party}/storage/items/{item}', [ConstantPartyStorageController::class, 'destroyItem']);
    Route::get('/constant-parties/{constant_party}/storage/former-members', [ConstantPartyStorageController::class, 'formerMembers']);
    Route::get('/constant-parties/{constant_party}/storage/characters/{character}/grants', [ConstantPartyStorageController::class, 'characterGrants']);
    Route::get('/constant-parties/{constant_party}/storage/items/{item}/grants', [ConstantPartyStorageController::class, 'itemGrants']);
    Route::post('/constant-parties/{constant_party}/storage/grants', [ConstantPartyStorageController::class, 'storeGrant']);
    Route::delete('/constant-parties/{constant_party}/storage/grants/{grant}', [ConstantPartyStorageController::class, 'revokeGrant']);

    Route::post('/guilds/{guild}/roulette/socket-token', [GuildRouletteSocketController::class, 'token'])->middleware('guild.member');

    Route::get('/guilds/{guild}/events', [EventController::class, 'index'])->middleware('guild.member');
    Route::get('/guilds/{guild}/events/{event}', [EventController::class, 'show'])->middleware('guild.member');
    Route::post('/guilds/{guild}/events', [EventController::class, 'store'])->middleware('guild.member', 'guild.role.permission:dobavliat-sobytie-kalendar');
    Route::match(['put', 'patch'], '/guilds/{guild}/events/{event}', [EventController::class, 'update'])->middleware('guild.member', 'guild.role.permission:redaktirovat-sobytie-kalendar');
    Route::delete('/guilds/{guild}/events/{event}', [EventController::class, 'destroy'])->middleware('guild.member', 'guild.role.permission:udaliat-sobytie-kalendar');
    Route::post('/guilds/{guild}/events/{event}/decline', [EventController::class, 'decline'])->middleware('guild.member');

    Route::get('/guilds/{guild}/bank/context', [GuildBankController::class, 'pageContext'])->middleware('guild.member');
    Route::get('/guilds/{guild}/bank/tiers', [GuildBankController::class, 'tiers'])->middleware('guild.member');
    Route::post('/guilds/{guild}/bank/tiers', [GuildBankController::class, 'storeTier'])->middleware('guild.member', 'guild.role.permission:dobavliat-predmety');
    Route::match(['put', 'patch'], '/guilds/{guild}/bank/tiers/{tier}', [GuildBankController::class, 'updateTier'])->middleware('guild.member', 'guild.role.permission:dobavliat-predmety');
    Route::delete('/guilds/{guild}/bank/tiers/{tier}', [GuildBankController::class, 'destroyTier'])->middleware('guild.member', 'guild.role.permission:dobavliat-predmety');
    Route::get('/guilds/{guild}/bank/items', [GuildBankController::class, 'items'])->middleware('guild.member');
    Route::post('/guilds/{guild}/bank/items', [GuildBankController::class, 'storeItem'])->middleware('guild.member', 'guild.role.permission:dobavliat-predmety');
    Route::match(['put', 'patch'], '/guilds/{guild}/bank/items/{item}', [GuildBankController::class, 'updateItem'])->middleware('guild.member', 'guild.role.permission:dobavliat-predmety');
    Route::delete('/guilds/{guild}/bank/items/{item}', [GuildBankController::class, 'destroyItem'])->middleware('guild.member', 'guild.role.permission:udaliat-predmety');
    Route::get('/guilds/{guild}/bank/items/{item}/grants', [GuildBankController::class, 'itemGrants'])->middleware('guild.member');
    Route::post('/guilds/{guild}/bank/grants', [GuildBankController::class, 'storeGrant'])->middleware('guild.member', 'guild.role.permission:peredavat-predmety-polzovateliam');
    Route::delete('/guilds/{guild}/bank/grants/{grant}', [GuildBankController::class, 'revokeGrant'])->middleware('guild.member', 'guild.role.permission:peredavat-predmety-polzovateliam');
    Route::get('/guilds/{guild}/bank/members/{character}/grants', [GuildBankController::class, 'memberGrants'])->middleware('guild.member');

    Route::get('/guilds/{guild}/auction/context', [GuildAuctionController::class, 'context'])->middleware('guild.member');
    Route::get('/guilds/{guild}/auction/lots', [GuildAuctionController::class, 'index'])->middleware('guild.member');
    Route::get('/guilds/{guild}/auction/history', [GuildAuctionController::class, 'history'])->middleware('guild.member');
    Route::get('/guilds/{guild}/auction/lots/{lot}', [GuildAuctionController::class, 'show'])->middleware('guild.member');
    Route::post('/guilds/{guild}/auction/lots', [GuildAuctionController::class, 'store'])->middleware('guild.member', 'guild.role.permission:dobavliat-predmety-na-aukcion');
    Route::post('/guilds/{guild}/auction/lots/{lot}/bid', [GuildAuctionController::class, 'bid'])->middleware('guild.member');
    Route::post('/guilds/{guild}/auction/lots/{lot}/close', [GuildAuctionController::class, 'close'])->middleware('guild.member', 'guild.role.permission:zakryvat-aukcion');

    Route::get('/guilds/{guild}/dkp/ledger', [GuildDkpController::class, 'ledger'])->middleware('guild.member');
    Route::get('/guilds/{guild}/members/{character}/dkp', [GuildDkpController::class, 'memberBalance'])->middleware('guild.member');
    Route::post('/guilds/{guild}/members/{character}/dkp/adjust', [GuildDkpController::class, 'adjustMemberBalance'])->middleware('guild.member', 'guild.role.permission:peredavat-predmety-polzovateliam');

    Route::get('/guilds/{guild}/event-history', [EventHistoryController::class, 'index'])->middleware('guild.member');
    Route::get('/guilds/{guild}/event-history/{eventHistory}', [EventHistoryController::class, 'show'])->middleware('guild.member');
    Route::post('/guilds/{guild}/event-history', [EventHistoryController::class, 'store'])->middleware('guild.member', 'guild.role.permission:dobavliat-sobytie');
    Route::match(['put', 'patch'], '/guilds/{guild}/event-history/{eventHistory}', [EventHistoryController::class, 'update'])->middleware('guild.member', 'guild.role.permission:redaktirovat-sobytie');
    Route::delete('/guilds/{guild}/event-history/{eventHistory}', [EventHistoryController::class, 'destroy'])->middleware('guild.member', 'guild.role.permission:udaliat-sobytie');

    Route::get('/event-history-titles', [EventHistoryTitleController::class, 'index']);
    Route::post('/event-history-titles', [EventHistoryTitleController::class, 'store']);
    Route::match(['put', 'patch'], '/event-history-titles/{eventHistoryTitle}', [EventHistoryTitleController::class, 'update']);
    Route::delete('/event-history-titles/{eventHistoryTitle}', [EventHistoryTitleController::class, 'destroy']);

    Route::get('/guilds/{guild}/raids', [RaidController::class, 'index'])->middleware('guild.member');
    Route::get('/guilds/{guild}/raids/{raid}', [RaidController::class, 'show'])->middleware('guild.member');
    Route::post('/guilds/{guild}/raids', [RaidController::class, 'store'])->middleware('guild.member', 'guild.role.permission:formirovat-reidy');
    Route::match(['put', 'patch'], '/guilds/{guild}/raids/{raid}', [RaidController::class, 'update'])->middleware('guild.member', 'guild.role.permission:formirovat-reidy');
    Route::delete('/guilds/{guild}/raids/{raid}', [RaidController::class, 'destroy'])->middleware('guild.member', 'guild.role.permission:udaliat-reidy');
    Route::put('/guilds/{guild}/raids/{raid}/composition', [RaidController::class, 'setComposition'])->middleware('guild.member', 'guild.role.permission:formirovat-reidy');
    Route::get('/guilds/{guild}/raids/{raid}/descendant-users', [RaidController::class, 'descendantUsers'])->middleware('guild.member');
    Route::match(['put', 'patch'], '/guilds/{guild}/raids/{raid}/recruitment', [RaidController::class, 'updateRecruitment'])->middleware('guild.member');
    Route::get('/guilds/{guild}/raids/{raid}/applications', [RaidController::class, 'applications'])->middleware('guild.member');
    Route::post('/guilds/{guild}/raids/{raid}/applications', [RaidController::class, 'submitApplication'])->middleware('guild.member');
    Route::post('/guilds/{guild}/raids/{raid}/applications/{application}/accept', [RaidController::class, 'acceptApplication'])->middleware('guild.member');
    Route::post('/guilds/{guild}/raids/{raid}/applications/{application}/reject', [RaidController::class, 'rejectApplication'])->middleware('guild.member');

    Route::get('/guilds/{guild}/shadow-matches/{character}', [ShadowGuildMemberController::class, 'matches'])
        ->middleware(['ensure.not.banned', 'throttle:60,1']);
    Route::prefix('/guilds/{guild}/shadow-members')
        ->middleware(['ensure.not.banned', 'guild.member', 'guild.role.permission:manage-shadow-members'])
        ->group(function () {
            Route::post('/', [ShadowGuildMemberController::class, 'store']);
            Route::patch('/{character}', [ShadowGuildMemberController::class, 'update']);
            Route::delete('/{character}', [ShadowGuildMemberController::class, 'destroy']);
        });

    Route::get('/guilds/{guild}/roster', [GuildController::class, 'roster'])->middleware('guild.member');
    Route::get('/guilds/{guild}/roster/{character}', [GuildController::class, 'showRosterMember'])->middleware('guild.member');
    Route::put('/guilds/{guild}/members/{character}/role', [GuildController::class, 'updateMemberRole'])->middleware('guild.member', 'guild.role.permission:meniat-izieniat-polzovateliu-rol');
    Route::match(['put', 'patch'], '/guilds/{guild}/members/{character}/dkp-coefficient', [GuildController::class, 'updateMemberDkpCoefficient'])->middleware('guild.member', 'guild.role.permission:peredavat-predmety-polzovateliam');
    Route::match(['put', 'patch'], '/guilds/{guild}/members/{character}/tags', [GuildController::class, 'updateMemberTags'])->middleware('guild.member', 'guild.role.permission:izmeniat-tegi-polzovatelei-gildii');
    Route::post('/guilds/{guild}/tags', [GuildController::class, 'storeTag'])->middleware('guild.member', 'guild.role.permission:dobavliat-teg-gildii');
    Route::delete('/guilds/{guild}/tags/{tag}', [GuildController::class, 'destroyTag'])->middleware('guild.member', 'guild.role.permission:udaliat-teg-gildii');
    Route::delete('/guilds/{guild}/members/{character}', [GuildController::class, 'excludeMember'])->middleware('guild.member', 'guild.role.permission:iskliucenie-polzovatelia-iz-gildii');
    Route::get('/guilds/{guild}/activity', [GuildActivityLogController::class, 'index'])->middleware('guild.member');
    Route::get('/guilds/{guild}/settings', [GuildController::class, 'settings'])->middleware('guild.member');
    Route::get('/guilds/{guild}/polls', [GuildPollController::class, 'index'])->middleware('guild.member');
    Route::get('/guilds/{guild}/polls/{poll}', [GuildPollController::class, 'show'])->middleware('guild.member');
    Route::post('/guilds/{guild}/polls', [GuildPollController::class, 'store'])->middleware('guild.member', 'guild.role.permission:dobavliat-gollosovanie');
    Route::match(['put', 'patch'], '/guilds/{guild}/polls/{poll}', [GuildPollController::class, 'update'])->middleware('guild.member', 'guild.role.permission:redaktirovat-gollosovanie');
    Route::delete('/guilds/{guild}/polls/{poll}', [GuildPollController::class, 'destroy'])->middleware('guild.member', 'guild.role.permission:udaliat-gollosovanie');
    Route::post('/guilds/{guild}/polls/{poll}/close', [GuildPollController::class, 'close'])->middleware('guild.member', 'guild.role.permission:zakryvat-gollosovanie');
    Route::post('/guilds/{guild}/polls/{poll}/reset', [GuildPollController::class, 'reset'])->middleware('guild.member', 'guild.role.permission:sbrasyvat-gollosovanie');
    Route::post('/guilds/{guild}/polls/{poll}/vote', [GuildPollController::class, 'vote'])->middleware('guild.member');
    Route::delete('/guilds/{guild}/polls/{poll}/vote', [GuildPollController::class, 'withdrawVote'])->middleware('guild.member');
    Route::get('/guilds/{guild}/posts', [GuildPostController::class, 'index'])->middleware('guild.member');
    Route::get('/guilds/{guild}/posts/pending', [GuildPostController::class, 'pending'])->middleware('guild.member', 'guild.role.permission:publikovat-post');
    Route::get('/guilds/{guild}/posts/{post}', [GuildPostController::class, 'show']);
    Route::get('/guilds/{guild}/posts/{post}/comments', [GuildPostCommentController::class, 'index']);
    Route::post('/guilds/{guild}/posts/{post}/comments', [GuildPostCommentController::class, 'store'])->middleware('guild.member', 'ensure.not.banned');
    Route::match(['put', 'patch'], '/guilds/{guild}/posts/{post}/comments/{comment}', [GuildPostCommentController::class, 'update'])->middleware('guild.member', 'ensure.not.banned');
    Route::delete('/guilds/{guild}/posts/{post}/comments/{comment}', [GuildPostCommentController::class, 'destroy'])->middleware('guild.member');
    Route::post('/guilds/{guild}/posts/{post}/view', [GuildPostController::class, 'recordView']);
    Route::post('/guilds/{guild}/posts/{post}/publish', [GuildPostController::class, 'publish'])->middleware('guild.member', 'guild.role.permission:publikovat-post');
    Route::post('/guilds/{guild}/posts/{post}/reject', [GuildPostController::class, 'reject'])->middleware('guild.member', 'guild.role.permission:publikovat-post');
    Route::post('/guilds/{guild}/posts/{post}/block', [GuildPostController::class, 'block'])->middleware('guild.member', 'guild.role.permission:publikovat-post');
    Route::post('/guilds/{guild}/posts/{post}/unblock', [GuildPostController::class, 'unblock'])->middleware('guild.member', 'guild.role.permission:publikovat-post');
    Route::post('/guilds/{guild}/leave', [GuildController::class, 'leave'])->middleware('guild.member');
    Route::get('/guilds/{guild}/roles', [GuildRoleController::class, 'index'])->middleware('guild.member', 'guild.role.permission:dobavliat-rol,meniat-izieniat-polzovateliu-rol,izmeniat-prava-roli,udaliat-rol');
    Route::get('/guilds/{guild}/permission-groups', [GuildRoleController::class, 'permissionGroups'])->middleware('guild.member', 'guild.role.permission:dobavliat-rol,meniat-izieniat-polzovateliu-rol,izmeniat-prava-roli,udaliat-rol');
    Route::post('/guilds/{guild}/roles', [GuildRoleController::class, 'store'])->middleware('guild.member', 'guild.role.permission:dobavliat-rol');
    Route::put('/guilds/{guild}/roles/{guild_role}/permissions', [GuildRoleController::class, 'updatePermissions'])->middleware('guild.member', 'guild.role.permission:izmeniat-prava-roli');
    Route::delete('/guilds/{guild}/roles/{guild_role}', [GuildRoleController::class, 'destroy'])->middleware('guild.member', 'guild.role.permission:udaliat-rol');
    Route::post('/guilds/{guild}/application-form-fields', [GuildApplicationFormFieldController::class, 'store'])->middleware('guild.member', 'guild.role.permission:redaktirovat-formu-zaiavki-v-giliudiiu');
    Route::put('/guilds/{guild}/application-form-fields/{form_field}', [GuildApplicationFormFieldController::class, 'update'])->middleware('guild.member', 'guild.role.permission:redaktirovat-formu-zaiavki-v-giliudiiu');
    Route::delete('/guilds/{guild}/application-form-fields/{form_field}', [GuildApplicationFormFieldController::class, 'destroy'])->middleware('guild.member', 'guild.role.permission:redaktirovat-formu-zaiavki-v-giliudiiu');
    Route::get('/guilds/{guild}/applications', [GuildApplicationController::class, 'index'])->middleware('guild.member', 'guild.role.permission:prosmotr-zaiavok-v-gildiiu');
    Route::get('/guilds/{guild}/applications/{application}', [GuildApplicationController::class, 'show'])->middleware('guild.member', 'guild.role.permission:prosmotr-zaiavok-v-gildiiu');
    // Просмотр заявки пользователем, который её подал
    Route::get('/guilds/{guild}/applications/{application}/owner', [GuildApplicationController::class, 'showForOwner']);
    Route::post('/guilds/{guild}/applications/{application}/withdraw', [GuildApplicationController::class, 'withdraw']);
    Route::get('/guilds/{guild}/applications/{application}/comments', [GuildApplicationCommentController::class, 'index']);
    Route::post('/guilds/{guild}/applications/{application}/comments', [GuildApplicationCommentController::class, 'store'])->middleware('ensure.not.banned');
    Route::match(['put', 'patch'], '/guilds/{guild}/applications/{application}/comments/{comment}', [GuildApplicationCommentController::class, 'update'])->middleware('ensure.not.banned');
    Route::delete('/guilds/{guild}/applications/{application}/comments/{comment}', [GuildApplicationCommentController::class, 'destroy']);
    Route::post('/guilds/{guild}/applications/{application}/accept-invitation', [GuildApplicationController::class, 'acceptInvitation']);
    Route::post('/guilds/{guild}/applications/{application}/decline-invitation', [GuildApplicationController::class, 'declineInvitation']);
    Route::post('/guilds/{guild}/applications/{application}/revoke-invitation', [GuildApplicationController::class, 'revokeInvitation'])->middleware('guild.member', 'guild.role.permission:podtverzdenie-ili-otklonenie-zaiavok');
    Route::post('/guilds/{guild}/applications/{application}/vote', [GuildApplicationController::class, 'vote'])->middleware('guild.member');
    Route::delete('/guilds/{guild}/applications/{application}/vote', [GuildApplicationController::class, 'removeVote'])->middleware('guild.member');
    Route::post('/guilds/{guild}/applications', [GuildApplicationController::class, 'store']);
    Route::post('/guilds/{guild}/invitations', [GuildApplicationController::class, 'invite'])->middleware('guild.member', 'guild.role.permission:podtverzdenie-ili-otklonenie-zaiavok');
    Route::post('/guilds/{guild}/applications/{application}/approve', [GuildApplicationController::class, 'approve'])->middleware('guild.member', 'guild.role.permission:podtverzdenie-ili-otklonenie-zaiavok');
    Route::post('/guilds/{guild}/applications/{application}/reject', [GuildApplicationController::class, 'reject'])->middleware('guild.member', 'guild.role.permission:podtverzdenie-ili-otklonenie-zaiavok');
    Route::post('/guilds', [GuildController::class, 'store']);
    Route::match(['put', 'patch'], '/guilds/{guild}', [GuildController::class, 'update']);
    Route::delete('/guilds/{guild}', [GuildController::class, 'destroy'])->middleware('guild.member');

    Route::get('/tags', [TagController::class, 'index']);
    Route::post('/tags', [TagController::class, 'store']);
    Route::delete('/tags/{tag}', [TagController::class, 'destroy']);

    Route::middleware(['admin.subdomain', 'permission:admnistrirovanie'])->group(function () {
        Route::get('/admin/feedback', [FeedbackController::class, 'index']);
        Route::get('/admin/landing-cta-clicks/stats', [AdminLandingCtaClickController::class, 'stats']);
        Route::get('/admin/posts', [AdminPostController::class, 'index']);
        Route::get('/admin/posts-pending-count', [AdminPostController::class, 'pendingCount']);
        Route::get('/admin/posts/suggest', [AdminPostController::class, 'suggest']);
        Route::get('/admin/posts/{post}', [AdminPostController::class, 'show']);
        Route::post('/admin/posts/{post}/publish', [AdminPostController::class, 'publish'])->middleware('permission:publikovat-post');
        Route::post('/admin/posts/{post}/reject', [AdminPostController::class, 'reject'])->middleware('permission:publikovat-post');
        Route::post('/admin/posts/{post}/block', [AdminPostController::class, 'block'])->middleware('permission:blokirovat-posty');
        Route::post('/admin/posts/{post}/hide', [AdminPostController::class, 'hide'])->middleware('permission:blokirovat-posty');
        Route::post('/admin/posts/{post}/unhide', [AdminPostController::class, 'unhide'])->middleware('permission:blokirovat-posty');
        Route::post('/admin/posts/{post}/unblock', [AdminPostController::class, 'unblock'])->middleware('permission:blokirovat-posty');
        Route::get('/admin/polls', [AdminPollController::class, 'index'])->middleware('permission:admnistrirovanie,prosmatirivat-golosovaniia');
        Route::delete('/admin/polls/{poll}', [AdminPollController::class, 'destroy'])->middleware('permission:udaliat-golosovanie');
        Route::get('/admin/comments', [AdminPostCommentController::class, 'index']);
        Route::post('/admin/comments/{comment}/hide', [AdminPostCommentController::class, 'hide'])->middleware('permission:skryvat-kommentarii');
        Route::post('/admin/comments/{comment}/unhide', [AdminPostCommentController::class, 'unhide'])->middleware('permission:skryvat-kommentarii');
        Route::delete('/admin/comments/{comment}', [AdminPostCommentController::class, 'destroy'])->middleware('permission:udaliat-kommentarii');
        Route::get('/admin/application-comments', [AdminGuildApplicationCommentController::class, 'index']);
        Route::post('/admin/application-comments/{comment}/hide', [AdminGuildApplicationCommentController::class, 'hide'])->middleware('permission:skryvat-kommentarii');
        Route::post('/admin/application-comments/{comment}/unhide', [AdminGuildApplicationCommentController::class, 'unhide'])->middleware('permission:skryvat-kommentarii');
        Route::delete('/admin/application-comments/{comment}', [AdminGuildApplicationCommentController::class, 'destroy'])->middleware('permission:udaliat-kommentarii');
        Route::get('/permission-groups', [PermissionGroupController::class, 'index']);
        Route::get('/permission-groups/{permission_group}', [PermissionGroupController::class, 'show']);
        Route::post('/permission-groups', [PermissionGroupController::class, 'store'])->middleware('permission:obshhie-roli');
        Route::put('/permission-groups/{permission_group}', [PermissionGroupController::class, 'update'])->middleware('permission:obshhie-roli');
        Route::delete('/permission-groups/{permission_group}', [PermissionGroupController::class, 'destroy'])->middleware('permission:obshhie-roli');
        Route::get('/permissions', [PermissionController::class, 'index']);
        Route::get('/permissions/{permission}', [PermissionController::class, 'show']);
        Route::post('/permissions', [PermissionController::class, 'store']);
        Route::put('/permissions/{permission}', [PermissionController::class, 'update']);
        Route::delete('/permissions/{permission}', [PermissionController::class, 'destroy']);
        Route::get('/roles', [RoleController::class, 'index']);
        Route::post('/roles', [RoleController::class, 'store'])->middleware('permission:obshhie-roli');
        Route::get('/roles/{role}', [RoleController::class, 'show']);
        Route::put('/roles/{role}', [RoleController::class, 'update'])->middleware('permission:obshhie-roli');
        Route::get('/users', [AdminUserController::class, 'index']);
        Route::get('/users/{user}', [AdminUserController::class, 'show']);
        Route::post('/users/{user}/resend-verification', [AdminUserController::class, 'resendVerification']);
        Route::get('/admin/characters', [AdminCharacterController::class, 'index']);
        Route::post('/testing/telegram', [AdminTestingController::class, 'telegram']);
        Route::post('/testing/email', [AdminTestingController::class, 'email']);
        Route::put('/users/{user}', [AdminUserController::class, 'update'])->middleware('permission:zablokirovat-polzovatelia');
        Route::put('/users/{user}/roles-permissions', [UserRolePermissionController::class, 'update'])->middleware('permission.roles-permissions');

        Route::post('/games', [GameController::class, 'store'])->middleware('permission:dobavliat-igru');
        Route::post('/games/{game}', [GameController::class, 'update'])->middleware('permission:redaktirovat-igru');
        Route::delete('/games/{game}', [GameController::class, 'destroy'])->middleware('permission:udaliat-igru');
        Route::post('/games/{game}/game-classes', [GameClassController::class, 'store'])->middleware('permission:redaktirovat-igru');
        Route::match(['put', 'post'], '/game-classes/{game_class}', [GameClassController::class, 'update'])->middleware('permission:redaktirovat-igru');
        Route::delete('/game-classes/{game_class}', [GameClassController::class, 'destroy'])->middleware('permission:redaktirovat-igru');
        Route::post('/games/{game}/localizations', [LocalizationController::class, 'store'])->middleware('permission:dobavliat-lokalizaciia');

        //        Route::get('/games/{game}/localizations/{localization}/servers', [ServerController::class, 'index'])->middleware('permission:dobaliat-server');
        Route::post('/games/{game}/localizations/{localization}/servers', [ServerController::class, 'store'])->middleware('permission:dobaliat-server');
        Route::put('/servers/{server}', [ServerController::class, 'update'])->middleware('permission:redaktirovat-server');
        Route::delete('/servers/{server}', [ServerController::class, 'destroy'])->middleware('permission:udaliat-server');

        Route::post('/games/{game}/localizations/{localization}/servers/merge', [ServerController::class, 'merge'])->middleware('permission:obieediniat-servera');
        Route::get('/games/{game}/localizations/{localization}/server-merges/current', [ServerController::class, 'currentMerge'])->middleware('permission:obieediniat-servera');
        Route::get('/server-merges/{server_merge}', [ServerController::class, 'showMerge'])->middleware('permission:obieediniat-servera');
        Route::post('/server-merges/{server_merge}/resume', [ServerController::class, 'resumeMerge'])->middleware('permission:obieediniat-servera');

        Route::put('/tags/{tag}', [TagController::class, 'update']);
    });
});
