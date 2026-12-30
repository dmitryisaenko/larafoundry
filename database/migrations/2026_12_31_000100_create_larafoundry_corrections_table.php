<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Corrections sent from the pages and not yet taken by the console (v0.61.0). A row goes as soon as they are. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('larafoundry_corrections', function (Blueprint $table) {
            $table->id();
            $table->uuid('ref')->unique(); // the console knows by it one that comes twice
            $table->string('user_id')->nullable()->index(); // a string: it fits integer and uuid keys
            $table->json('body');
            $table->json('pictures')->nullable();
            $table->timestamp('refused_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('larafoundry_corrections');
    }
};
