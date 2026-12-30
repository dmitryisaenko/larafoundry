<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Corrections\Models;

use Dmitryisaenko\LaraFoundry\Corrections\Support\CorrectionPictures;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * What a visitor has sent, waiting for the console to take it (v0.61.0).
 *
 * @property int $id
 * @property string $ref
 * @property string|null $user_id
 * @property array<string, mixed> $body as the console gets it
 * @property list<string>|null $pictures names, see CorrectionPictures
 * @property Carbon|null $refused_at since when the console says it is wrong
 */
class Correction extends Model
{
    protected $table = 'larafoundry_corrections';

    protected $guarded = [];

    protected $casts = ['body' => 'array', 'pictures' => 'array', 'refused_at' => 'datetime'];

    protected static function booted(): void
    {
        self::deleted(fn (self $gone) => CorrectionPictures::forget($gone->pictures ?? []));
    }
}
