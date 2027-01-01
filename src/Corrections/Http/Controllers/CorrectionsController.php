<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Corrections\Http\Controllers;

use Dmitryisaenko\LaraFoundry\Corrections\Models\Correction;
use Dmitryisaenko\LaraFoundry\Corrections\Support\CorrectionPictures;
use Dmitryisaenko\LaraFoundry\Corrections\Support\CorrectionRules;
use Dmitryisaenko\LaraFoundry\Corrections\Support\CorrectionsLink;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Lang;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/** The script of the pages (resources/js/corrections.js) and what it asks and sends. Open to guests. */
class CorrectionsController
{
    private const FILE = __DIR__.'/../../../../resources/js/corrections.js';

    private const TAGS = ['normal', 'important', 'urgent'];

    public function __construct(private readonly CorrectionRules $rules, private readonly CorrectionsLink $link) {}

    /** The address of the script changes with the script, so it may be kept forever. */
    public static function scriptUrl(): string
    {
        return route('larafoundry.corrections.script', ['v' => substr((string) md5_file(self::FILE), 0, 10)], absolute: false);
    }

    public function script(): Response
    {
        return response((string) file_get_contents(self::FILE), 200, [
            'Content-Type' => 'text/javascript; charset=utf-8',
            'Cache-Control' => 'public, max-age=31536000, immutable',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /** Keys were pressed or fingers held: which window opens, and in which words. The refusal says nothing of why. */
    public function ask(Request $request): JsonResponse
    {
        abort_unless($request->isJson(), 415);
        $asked = $request->validate([...$this->way(), 'lang' => ['nullable', 'string', 'max:10']]);
        $may = $this->rules->allowed($request, $asked['way'], (string) ($asked['combination'] ?? ''));
        $this->link->later(); // so that a change in the console comes soon even where nothing runs the schedule

        return response()->json($may === [CorrectionRules::TEXT => null, CorrectionRules::PICTURES => null] ? $may : [
            ...$may, 'words' => $this->words((string) ($asked['lang'] ?? '')),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        abort_unless($request->isJson(), 415); // a page of another site cannot send JSON here
        $way = $request->validate($this->way());
        $what = $request->has('was') ? CorrectionRules::TEXT : CorrectionRules::PICTURES;
        $may = $this->rules->allowed($request, $way['way'], (string) ($way['combination'] ?? ''))[$what];
        abort_if($may === null, 403);

        $body = $what === CorrectionRules::TEXT ? $this->wording($request) : $this->remark($request);
        $known = $may === CorrectionRules::KNOWN;
        $user = $request->user();
        $ref = $body['ref'] ?? (string) Str::uuid();
        if (Correction::query()->where('ref', $ref)->exists()) {
            return response()->json(status: 201); // our answer was lost, and it was sent again; one gone already the console knows by its ref
        }
        abort_if(Correction::query()->count() >= (int) config('larafoundry-corrections.most', 500), 429);

        Correction::query()->create([
            'ref' => $ref,
            'user_id' => $user?->getAuthIdentifier(),
            'pictures' => $this->pictures($request, $body),
            'body' => [
                ...array_map(strval(...), array_diff_key($body, ['ref' => 0, 'pictures' => 0, 'tag' => 0, 'program' => 0])),
                ...$this->page($request, $body, $known),
                'who' => $this->rules->who($request),
                'way' => $way['way'],
                'known' => $known,
                'tag' => $known ? ($body['tag'] ?? self::TAGS[0]) : self::TAGS[0],
                // Of an operator it is the account they are signed in as, not who has written.
                'person' => $user === null ? null : [
                    'id' => (string) $user->getAuthIdentifier(),
                    'name' => trim(($user->name ?? '').' '.($user->lastname ?? '')),
                    'email' => $user->email ?? null,
                ],
                'sent_at' => now()->toIso8601String(),
            ],
        ]);
        $this->link->later();

        return response()->json(status: 201);
    }

    /** Another wording for the text that was selected. */
    private function wording(Request $request): array
    {
        $wording = $request->validate([
            ...$this->where(),
            'text_before' => ['nullable', 'string', 'max:400'],
            'was' => ['required', 'string', 'max:3000'],
            'text_after' => ['nullable', 'string', 'max:400'],
            'proposed' => ['nullable', 'string', 'max:5000', 'different:was'], // empty: to take it out
        ]);
        // Laravel cuts the spaces off whatever comes, and the words around would stick to the text. These two as they were sent.
        $sent = json_decode($request->getContent(), true);
        foreach (['text_before', 'text_after'] as $around) {
            if (isset($wording[$around]) && is_string($sent[$around] ?? null) && mb_strlen($sent[$around]) <= 400) {
                $wording[$around] = $sent[$around];
            }
        }

        return $wording;
    }

    /** Nothing was selected: what is wrong with the page, in words and by screenshots. */
    private function remark(Request $request): array
    {
        return $request->validate([
            ...$this->where(),
            'message' => ['required_without:pictures', 'nullable', 'string', 'max:5000'],
            'pictures' => ['nullable', 'array', 'list', 'max:'.CorrectionPictures::MOST],
            'pictures.*' => ['string', 'max:'.CorrectionPictures::LONGEST],
        ]);
    }

    /** @return list<string>|null the names they are kept under */
    private function pictures(Request $request, array $body): ?array
    {
        if (blank($body['pictures'] ?? null)) {
            return null;
        }
        $theirs = Correction::query()->whereNotNull('pictures')->where('user_id', $request->user()?->getAuthIdentifier());
        abort_if($theirs->count() >= (int) config('larafoundry-corrections.most_pictured', 60), 429);

        $names = [];
        foreach ($body['pictures'] as $sent) {
            $name = CorrectionPictures::keep($sent);
            if ($name === null) {
                CorrectionPictures::forget($names);
                throw ValidationException::withMessages(['pictures' => trans('larafoundry::corrections.unreadable')]);
            }
            $names[] = $name;
        }

        return $names;
    }

    private function way(): array
    {
        return [
            'way' => ['required', Rule::in([CorrectionRules::KEYS, CorrectionRules::TOUCH, CorrectionRules::CODE])],
            'combination' => ['nullable', 'string', 'max:40'],
        ];
    }

    private function where(): array
    {
        return [
            'ref' => ['nullable', 'uuid'],
            'path' => ['required', 'string', 'max:500', 'regex:~^/(?!/)~'],
            'query' => ['nullable', 'string', 'max:1000', 'regex:/^[?#]/'],
            'program' => ['nullable', 'boolean'],
            'component' => ['nullable', 'string', 'max:255'],
            'place' => ['nullable', 'string', 'max:255'],
            'screen' => ['nullable', 'string', 'max:255'],
            'lang' => ['nullable', 'string', 'max:10'],
            'tag' => ['nullable', Rule::in(self::TAGS)],
        ];
    }

    /**
     * Which page it was, and what of ours draws it. In the program an address may name a customer or an order, and what
     * was searched for: of a visitor it goes without the ids, the keys of private links
     * and the values. One of us sends it whole, to open the same.
     */
    private function page(Request $request, array $body, bool $known): array
    {
        $site = $request->getSchemeAndHttpHost();
        $query = (string) ($body['query'] ?? '');
        $path = $body['path'];
        try {
            $route = Route::getRoutes()->match(Request::create($site.$path));
        } catch (Throwable) {
            $route = null; // no such page, or a file of the web server
        }

        if (($body['program'] ?? false) && ! $known) {
            $path = (string) preg_replace('~[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|(?<=/)[0-9a-z]{20,}(?=/|$)|\d+~i', '…', $path);
            parse_str(ltrim((string) strtok($query, '#'), '?'), $asked);
            $query = $asked === [] || ! str_starts_with($query, '?') ? '' : '?'.implode('&', array_map(fn ($name): string => $name.'=…', array_keys($asked)));
        }

        return [
            'site' => $site,
            'path' => $path,
            'query' => $query,
            'route' => (string) $route?->getName(),
            'action' => $route === null || $route->isFallback ? '' : $route->getActionName(),
            'browser' => mb_substr((string) $request->userAgent(), 0, 300),
        ];
    }

    /** In the language of the page: a site may have it in its address and not in the session. */
    private function words(string $lang): array
    {
        $known = preg_match('/^[a-z]{2}(?:[-_][A-Za-z]{2,4})?$/', $lang) === 1 && Lang::hasForLocale('larafoundry::corrections.title', $lang);

        // A translation of a host may be older than a word: that one is said in English, not "undefined".
        return array_replace((array) trans('larafoundry::corrections', [], 'en'), (array) trans('larafoundry::corrections', [], $known ? $lang : null));
    }
}
