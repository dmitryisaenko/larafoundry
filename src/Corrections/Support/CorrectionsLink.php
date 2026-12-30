<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Corrections\Support;

use Dmitryisaenko\LaraFoundry\Corrections\Models\Correction;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * The talk with the console (v0.61.0): takes the rules from it, gives it what was sent from the pages. A correction stays
 * here until the console has said yes, so nothing is lost while it is silent.
 *
 *   GET  {console}/api/corrections/rules   -> {guest: {text: {all, computer, phone}, pictures: {...}}, user: {...}, combination}
 *   POST {console}/api/corrections         multipart: `body` (JSON), `pictures[]` (webp) -> 2xx; 422 - it is wrong, do not repeat
 *
 * Both carry the key of the project in `X-Corrections-Key`, its name and its address: that is how it appears there.
 */
class CorrectionsLink
{
    /** The rules are asked for again once they are older. */
    private const RULES_SECONDS = 240;

    /** A console that does not answer is left alone that long: every try holds a worker of the server. */
    private const SILENT_SECONDS = 60;

    /** One time: the rest goes with the next. */
    private const AT_ONCE = 50;

    /** One the console says is wrong is kept that long, in case the console itself was. */
    private const REFUSED_DAYS = 30;

    public function __construct(private readonly CorrectionRules $rules) {}

    /** After an answer to a visitor, never before it: the console may be slow. */
    public function later(): void
    {
        app()->terminating(function (): void {
            rescue(fn () => $this->sync());
        });
    }

    /** @return bool whether the console has answered everything asked */
    public function sync(bool $anew = false): bool
    {
        if (! CorrectionRules::enabled()) {
            return false;
        }

        // Two at once would send the same twice. The one that came second leaves its work to the first or to the schedule.
        return (bool) Cache::lock('larafoundry:corrections.sync', 300)->get(fn () => $this->takeRules($anew) && $this->give());
    }

    private function takeRules(bool $anew): bool
    {
        if (! $anew && Cache::has('larafoundry:corrections.fresh')) {
            return true;
        }
        if (! $anew && Cache::has('larafoundry:corrections.silent')) {
            return false;
        }
        $answer = $this->asked(fn (PendingRequest $console) => $console->timeout(10)->get('/api/corrections/rules'));
        if (! $answer?->successful() || ! $this->rules->keep($answer->json())) {
            Cache::put('larafoundry:corrections.silent', true, self::SILENT_SECONDS);

            return false;
        }
        Cache::put('larafoundry:corrections.fresh', true, self::RULES_SECONDS);

        return true;
    }

    private function give(): bool
    {
        Correction::query()->where('refused_at', '<', now()->subDays(self::REFUSED_DAYS))->get()->each->delete();

        // Those never refused go first: a wrong one must not stand in the way of the others.
        foreach (Correction::query()->orderByRaw('refused_at is not null')->orderBy('id')->limit(self::AT_ONCE)->get() as $waiting) {
            $answer = $this->asked(function (PendingRequest $console) use ($waiting): Response {
                $console->timeout(30)->asMultipart();
                foreach ($waiting->pictures ?? [] as $n => $name) {
                    $picture = CorrectionPictures::read($name);
                    if ($picture !== null) {
                        $console->attach('pictures[]', $picture, "{$n}.webp", ['Content-Type' => 'image/webp']);
                    }
                }

                return $console->post('/api/corrections', ['body' => json_encode(['ref' => $waiting->ref, ...$waiting->body])]);
            });
            if ($answer?->successful()) {
                $waiting->delete();
            } elseif ($answer?->status() === 422) {
                if ($waiting->refused_at === null) {
                    Log::warning('larafoundry corrections: the console refuses one', ['id' => $waiting->id, 'answer' => mb_substr($answer->body(), 0, 500)]);
                    $waiting->update(['refused_at' => now()]);
                }
            } else {
                return false; // silent, or the key does not fit: no use in asking about the others
            }
        }

        return true;
    }

    /** @param  callable(PendingRequest): Response  $ask */
    private function asked(callable $ask): ?Response
    {
        try {
            $answer = $ask(Http::baseUrl(rtrim((string) config('larafoundry-corrections.console.url'), '/'))
                ->acceptJson()->connectTimeout(4)->withoutRedirecting() // the key is not for whoever it is sent on to
                ->withHeaders([
                    'X-Corrections-Key' => (string) config('larafoundry-corrections.console.key'),
                    'X-Corrections-Name' => rawurlencode((string) (config('larafoundry-corrections.name') ?? config('app.name'))),
                    'X-Corrections-Site' => (string) config('app.url'),
                ]));
        } catch (ConnectionException) {
            $answer = null;
        }
        if (! $answer?->successful() && $answer?->status() !== 422) {
            Log::notice('larafoundry corrections: no use of the console', ['status' => $answer?->status()]);
        }

        return $answer;
    }
}
