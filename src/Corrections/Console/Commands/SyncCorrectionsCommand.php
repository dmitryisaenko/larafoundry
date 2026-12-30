<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Corrections\Console\Commands;

use Dmitryisaenko\LaraFoundry\Corrections\Models\Correction;
use Dmitryisaenko\LaraFoundry\Corrections\Support\CorrectionRules;
use Dmitryisaenko\LaraFoundry\Corrections\Support\CorrectionsLink;
use Illuminate\Console\Command;

/**
 * Takes from the console who may send corrections and gives it those that wait. The core puts it on the schedule itself
 * while the corrections are on; by hand it tells whether the address and the key of the console fit.
 */
class SyncCorrectionsCommand extends Command
{
    protected $signature = 'larafoundry:corrections-sync';

    protected $description = 'Exchange with the console of corrections: its rules here, what was sent from the pages there';

    public function handle(CorrectionsLink $link): int
    {
        if (! CorrectionRules::enabled()) {
            $this->components->error('Corrections are off: LARAFOUNDRY_CORRECTIONS, LARAFOUNDRY_CORRECTIONS_URL (https) and LARAFOUNDRY_CORRECTIONS_KEY are needed.');

            return self::FAILURE;
        }
        $answered = $link->sync(anew: true);
        $waiting = Correction::query()->count();
        $answered
            ? $this->components->info("The console has answered. Waiting here: {$waiting}.")
            : $this->components->error("The console has not answered as it should (see the log). Waiting here: {$waiting}.");

        return $answered ? self::SUCCESS : self::FAILURE;
    }
}
