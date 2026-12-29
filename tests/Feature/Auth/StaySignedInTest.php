<?php

declare(strict_types=1);

use Dmitryisaenko\LaraFoundry\Auth\Models\UserSession;
use Dmitryisaenko\LaraFoundry\Auth\Qr\Models\SignInRequest;
use Dmitryisaenko\LaraFoundry\Tests\Fixtures\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Route;

uses(RefreshDatabase::class);

/*
| "Remember me" lasts until the person signs out of this very browser, or of the
| others on purpose. With one browser nothing of it can be seen: hence two.
*/

beforeEach(function () {
    Route::middleware(['web', 'auth'])->get('/inside', fn () => 'in');
    $this->user = User::create(['name' => 'Joe', 'email' => 'joe@x.test', 'password' => 'secret-pass', 'email_verified_at' => now()]);
});

function rememberedBy(): string
{
    return Auth::guard('web')->getRecallerName();
}

/** A browser whose session has ended: only the cookie is left. */
function browser(object $test, ?string $cookie = null): object
{
    Auth::forgetGuards();
    app('session.store')->invalidate();
    (fn () => $this->defaultCookies = [])->call($test);

    return $cookie === null ? $test : $test->withCookie(rememberedBy(), $cookie);
}

/** @return string the cookie of a browser that has ticked the box */
function signInRemembered(object $test): string
{
    return browser($test)->post('/login', ['email' => 'joe@x.test', 'password' => 'secret-pass', 'remember' => true])
        ->assertRedirect()->getCookie(rememberedBy())->getValue();
}

function comesBack(object $test, string $cookie): bool
{
    return browser($test, $cookie)->get('/inside')->isOk();
}

it('leaves the phone signed in when the person signs out on the computer', function () {
    $phone = signInRemembered($this);
    $computer = signInRemembered($this);

    $left = browser($this, $computer)->post('/logout')->assertRedirect();

    $this->assertGuest();
    expect($left->getCookie(rememberedBy())->isCleared())->toBeTrue()
        ->and(comesBack($this, $phone))->toBeTrue();
});

it('SECURITY: a device signed out from another one does not come back by itself', function (string $address) {
    $phone = signInRemembered($this);
    $here = signInRemembered($this);
    $row = UserSession::create(['user_id' => $this->user->id, 'session_id' => 'phone', 'login_method' => 'native']);

    $answer = browser($this, $here)->delete(str_replace('{row}', (string) $row->id, $address))->assertRedirect();

    expect(comesBack($this, $phone))->toBeFalse()
        ->and(comesBack($this, $answer->getCookie(rememberedBy())->getValue()))->toBeTrue();
})->with(['/auth/sessions/others', '/auth/sessions/{row}']);

it('SECURITY: a new password or e-mail is remembered by this browser alone', function (string $address, array $fields) {
    $phone = signInRemembered($this);

    $answer = browser($this, signInRemembered($this))->put($address, ['current_password' => 'secret-pass', ...$fields])->assertSessionHasNoErrors();

    expect(comesBack($this, $phone))->toBeFalse()
        ->and(comesBack($this, $answer->getCookie(rememberedBy())->getValue()))->toBeTrue();
})->with([
    ['/user/password', ['password' => 'Another-secret-77', 'password_confirmation' => 'Another-secret-77']],
    ['/user/profile-information', ['name' => 'Joe', 'email' => 'new@x.test']],
]);

it('minds the box at a sign-in by a QR code', function () {
    $scan = function (bool $remember) {
        $request = (new SignInRequest)->forceFill(['token' => hash('sha256', (string) $remember), 'approved' => true, 'user_id' => $this->user->id, 'expires_at' => now()->addMinute()]);
        $request->save();

        return browser($this)->withSession(['larafoundry_qr_id' => $request->id])->postJson(route('larafoundry.qr.poll'), ['remember' => $remember])->assertJson(['result' => true]);
    };

    expect($scan(false)->getCookie(rememberedBy()))->toBeNull()
        ->and(comesBack($this, $scan(true)->getCookie(rememberedBy())->getValue()))->toBeTrue();
});
