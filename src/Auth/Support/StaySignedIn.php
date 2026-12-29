<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Auth\Support;

use Illuminate\Auth\SessionGuard;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Str;

/**
 * "Remember me" (v0.60.3). An account has ONE token for all its browsers, and
 * Laravel's `logout()` changes it: signing out on the computer made the phone ask
 * for the password as soon as its session ended. So the token changes only when
 * the other devices are meant to forget the person - "sign out of the others", a
 * new password, a new e-mail - and an ordinary sign-out leaves it alone
 * (SignOutController). Where they are meant to, ending their sessions is not
 * enough: with the old token they came back by themselves at the next page.
 */
final class StaySignedIn
{
    private const MINUTES = 576000; // 400 days, the most a browser keeps; the same as SessionGuard

    /** The other browsers forget the person; this one goes on remembering if it did. */
    public static function nowhereElse(Authenticatable $user): void
    {
        $user->setRememberToken(Str::random(60));
        $user::withoutTimestamps(fn () => $user->saveQuietly());

        $guard = Auth::guard('web');
        if (! $guard instanceof SessionGuard || ! request()->hasCookie($guard->getRecallerName())) {
            return;
        }

        Cookie::queue($guard->getRecallerName(), implode('|', [
            $user->getAuthIdentifier(), $user->getRememberToken(), $guard->hashPasswordForCookie($user->getAuthPassword()),
        ]), self::MINUTES);
    }
}
