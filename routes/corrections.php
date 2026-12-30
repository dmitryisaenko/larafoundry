<?php

declare(strict_types=1);

use Dmitryisaenko\LaraFoundry\Corrections\Http\Controllers\CorrectionsController;
use Dmitryisaenko\LaraFoundry\Corrections\Support\CorrectionRules;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| LaraFoundry corrections (v0.61.0)
|--------------------------------------------------------------------------
| Open to guests: who sent it is told by the session alone, whether they may is
| decided by CorrectionRules on every request. Off, nothing is registered.
*/

if (CorrectionRules::enabled()) {
    // Outside `web`: it is cached publicly, and no cookie may come with it. No `.js` in the address: many servers
    // look for such a file on the disk and never ask PHP.
    Route::get('corrections/script', [CorrectionsController::class, 'script'])->name('larafoundry.corrections.script');

    // The token of the session is not asked for, an open page may stand for days: another site cannot send the JSON
    // these two take. (The two names are one middleware, of Laravel 13 and of 12.)
    Route::middleware(['web', 'throttle:larafoundry-corrections'])
        ->withoutMiddleware([PreventRequestForgery::class, ValidateCsrfToken::class])
        ->group(function () {
            Route::post('corrections/ask', [CorrectionsController::class, 'ask'])->name('larafoundry.corrections.ask');
            Route::post('corrections', [CorrectionsController::class, 'store'])->name('larafoundry.corrections.store');
        });
}
