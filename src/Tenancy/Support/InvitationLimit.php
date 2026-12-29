<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Tenancy\Support;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;

/**
 * How many letters with an invitation one person may cause in a day. They go to
 * addresses the person names, with a company name of their own choice in them, so
 * without a ceiling an account is a free mailing service. By the person, not by the
 * company: companies are made without a limit.
 */
final class InvitationLimit
{
    /** @throws ValidationException when there are fewer left than asked for; nothing is counted then */
    public static function take(Authenticatable $user, int $letters = 1): void
    {
        $key = 'larafoundry-invitations:'.$user->getAuthIdentifier();
        $most = (int) config('larafoundry.tenancy.invitations_per_day', 50);

        if (RateLimiter::remaining($key, $most) < $letters) {
            throw ValidationException::withMessages(['email' => __('larafoundry::tenancy.too_many_invitations', ['max' => $most])]);
        }

        RateLimiter::increment($key, 86400, $letters);
    }
}
