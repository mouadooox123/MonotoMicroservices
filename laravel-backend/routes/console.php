<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Facades\Storage;
use App\Models\Analysis;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('neonsplit:purge', function () {
    Analysis::where('expires_at', '<=', now())->each(function (Analysis $analysis) {
        if ($analysis->upload_path) {
            Storage::disk('local')->delete($analysis->upload_path);
        }
        $analysis->delete();
    });
    $this->info('Analyses expirées supprimées.');
})->purpose('Effacer les résultats et sources arrivés à expiration');

Schedule::command('neonsplit:purge')->hourly()->withoutOverlapping();
