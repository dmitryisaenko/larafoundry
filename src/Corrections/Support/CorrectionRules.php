<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Corrections\Support;

use Dmitryisaenko\LaraFoundry\Admin\Support\ActingAsSomeoneElse;
use Dmitryisaenko\LaraFoundry\Settings\Models\Setting;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/**
 * Who may send a correction from the pages (v0.61.0). It is decided in the console; the last answer of it is kept here
 * and holds while the console is silent. Until it has answered once nobody may.
 *
 * For a guest and for a signed-in person apart, and for a text and for pictures apart: everybody or nobody, and beside
 * it whoever knows the secret - a combination of keys on a computer, three fingers held on a phone, which nothing on the
 * page tells of. An operator signed in as somebody else may do everything.
 *
 * ⚠️ The combination is never put into a page: the page asks whether the keys pressed are the ones.
 */
class CorrectionRules
{
    public const TEXT = 'text';

    public const PICTURES = 'pictures';

    public const ANYBODY = 'anybody';

    public const KNOWN = 'known';

    /** Ctrl+Enter, the one that is told to everybody. */
    public const KEYS = 'keys';

    /** Three fingers held on a phone. */
    public const TOUCH = 'touch';

    /** Another combination, perhaps the secret one. */
    public const CODE = 'code';

    /** As resources/js/corrections.js spells them. Without Shift or Alt it would be a combination of the browser. */
    public const COMBINATION = '/^ctrl(?=\+(?:alt|shift)\+)(?:\+alt)?(?:\+shift)?\+(?:Enter|Key[A-Z]|Digit\d)$/';

    private const SETTING = 'corrections.rules';

    public function __construct(private readonly ActingAsSomeoneElse $acting) {}

    public static function enabled(): bool
    {
        return config('larafoundry-corrections.enabled') === true
            && filled(config('larafoundry-corrections.console.key'))
            && preg_match('~^(?:https://|http://(?:localhost|127\.0\.0\.1)(?=[:/]|$))~', (string) config('larafoundry-corrections.console.url')) === 1;
    }

    /** guest, user or operator (one signed in as somebody else). */
    public function who(Request $request): string
    {
        return match (true) {
            $request->user() === null => 'guest',
            $this->acting->active($request) => 'operator',
            default => 'user',
        };
    }

    /**
     * What may be sent so: not at all (null), as ANYBODY may, or as one of us, who is KNOWN by the secret or is an
     * operator.
     *
     * @return array{text: string|null, pictures: string|null}
     */
    public function allowed(Request $request, string $way, string $combination = ''): array
    {
        $rules = $this->all();
        $secret = $way === self::CODE && $rules !== null && $rules['combination'] !== '' && hash_equals($rules['combination'], $combination);
        if ($rules === null || ($way === self::CODE && ! $secret)) {
            return [self::TEXT => null, self::PICTURES => null];
        }
        $who = $this->who($request);
        if ($who === 'operator') {
            return [self::TEXT => self::KNOWN, self::PICTURES => self::KNOWN];
        }

        return array_map(fn (array $rule): ?string => match (true) {
            $secret && ($rule['computer'] || $rule['all']) => self::KNOWN,
            $rule['all'] => self::ANYBODY,
            $way === self::TOUCH && $rule['phone'] => self::KNOWN,
            default => null,
        }, $rules[$who]);
    }

    /** Whether the pages need the script at all. Asked for everybody at once: in the program one signs in and out without loading the page anew. */
    public function anyWay(Request $request): bool
    {
        $rules = $this->all();

        return $rules !== null && ($this->who($request) === 'operator' || str_contains((string) json_encode([$rules['guest'], $rules['user']]), 'true'));
    }

    /** Whether to say on the page that a text may be corrected: only where everybody may. */
    public function told(Request $request): bool
    {
        $who = $this->who($request);

        return self::enabled() && $who !== 'operator' && ($this->all()[$who][self::TEXT]['all'] ?? false);
    }

    /** @return array{guest: array<string, array<string, bool>>, user: array<string, array<string, bool>>, combination: string}|null */
    public function all(): ?array
    {
        // `false`: the console has not answered yet. Kept forever and not for a while: a page with the hint asks each time.
        $kept = Cache::rememberForever($this->cacheKey(), fn () => json_decode((string) $this->row()->value('value'), true) ?: false);

        return is_array($kept) ? self::clean($kept) : null;
    }

    /** What the console has answered. */
    public function keep(mixed $answer): bool
    {
        if (! is_array($answer) || ! is_array($answer['guest'] ?? null) || ! is_array($answer['user'] ?? null)) {
            return false;
        }
        Setting::query()->updateOrCreate(['scope' => 'app', 'scope_id' => '0', 'key' => self::SETTING], ['value' => json_encode(self::clean($answer))]);
        Cache::forget($this->cacheKey());

        return true;
    }

    /** Whatever is missing or not a plain yes is a no. */
    private static function clean(array $given): array
    {
        $clean = [];
        foreach (['guest', 'user'] as $who) {
            foreach ([self::TEXT, self::PICTURES] as $what) {
                foreach (['all', 'computer', 'phone'] as $how) {
                    $clean[$who][$what][$how] = ($given[$who][$what][$how] ?? null) === true;
                }
            }
        }
        $combination = $given['combination'] ?? '';
        $clean['combination'] = is_string($combination) && preg_match(self::COMBINATION, $combination) === 1 ? $combination : '';

        return $clean;
    }

    private function row(): mixed
    {
        return Setting::query()->where(['scope' => 'app', 'scope_id' => '0', 'key' => self::SETTING]);
    }

    private function cacheKey(): string
    {
        return 'larafoundry:'.self::SETTING;
    }
}
