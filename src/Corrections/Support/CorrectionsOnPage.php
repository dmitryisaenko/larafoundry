<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Corrections\Support;

use Dmitryisaenko\LaraFoundry\Corrections\Http\Controllers\CorrectionsController;
use Illuminate\Support\Facades\Vite;

/**
 * What a host puts into its Blade templates (v0.61.0):
 *
 *   @larafoundryCorrections               before </body> of an open page
 *   @larafoundryCorrections('program')    in the root template of the Inertia pages: they show people's data, so nothing
 *                                       around the selection is taken there and the ids are cut out of the address
 *
 *   @larafoundryCorrectionsHint           where the page may say that a mistake can be corrected
 *
 * Each prints nothing where this person may send nothing. An answer that carries a policy with a nonce of its own and not
 * Vite's gives the nonce as the second parameter.
 */
class CorrectionsOnPage
{
    public function __construct(private readonly CorrectionRules $rules) {}

    public function script(string $page = 'open', ?string $nonce = null): string
    {
        if (! CorrectionRules::enabled() || ! $this->rules->anyWay(request())) {
            return '';
        }
        $nonce ??= Vite::cspNonce();

        return sprintf(
            '<script type="module" src="%s" data-larafoundry-corrections="%s" data-at="%s"%s></script>',
            e(CorrectionsController::scriptUrl()),
            $page === 'program' ? 'program' : 'open',
            e(route('larafoundry.corrections.store', absolute: false)),
            $nonce === null || $nonce === '' ? '' : ' nonce="'.e($nonce).'"',
        );
    }

    /** Two wordings, for a computer and for a phone: the script shows the one that fits. Without it neither would work. */
    public function hint(): string
    {
        if (! $this->rules->told(request())) {
            return '';
        }

        return sprintf(
            '<p class="larafoundry-corrections-hint" data-corrections-hint hidden><span data-corrections-keys>%s</span><span data-corrections-touch hidden>%s</span></p>',
            e(trans('larafoundry::corrections.hint_keys')),
            e(trans('larafoundry::corrections.hint_touch')),
        );
    }
}
