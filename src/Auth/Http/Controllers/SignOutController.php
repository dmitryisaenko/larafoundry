<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Auth\Http\Controllers;

use Dmitryisaenko\LaraFoundry\Auth\Models\UserSession;
use Dmitryisaenko\LaraFoundry\Auth\Support\StaySignedIn;
use Illuminate\Http\Request;
use Laravel\Fortify\Contracts\LogoutResponse;
use Laravel\Fortify\Http\Controllers\AuthenticatedSessionController;

/**
 * Fortify's `POST /logout`, out of this browser alone: its own also changes the
 * token of "remember me", which signs the person out everywhere ({@see StaySignedIn}).
 * Bound over Fortify's controller, the route stays Fortify's.
 */
class SignOutController extends AuthenticatedSessionController
{
    public function destroy(Request $request): LogoutResponse
    {
        if ($request->hasSession()) {
            UserSession::query()->where('session_id', $request->session()->getId())->delete();
        }

        $this->guard->logoutCurrentDevice();

        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return app(LogoutResponse::class);
    }
}
