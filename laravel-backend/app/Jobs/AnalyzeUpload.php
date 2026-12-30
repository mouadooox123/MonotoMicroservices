<?php

namespace App\Jobs;

use App\Models\Analysis;
use App\Services\AnalysisEngine;
use App\Services\EngineException;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Storage;

class AnalyzeUpload implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;
    public int $timeout = 180;

    public function __construct(public readonly string $analysisId) {}

    public function handle(AnalysisEngine $engine): void
    {
        $analysis = Analysis::findOrFail($this->analysisId);
        $upload = $analysis->upload_path;
        try {
            $analysis->publish('VALIDATING', 8, 'Vérification du fichier et de son empreinte…');
            $cached = Analysis::where('owner_id', $analysis->owner_id)
                ->where('cache_key', $analysis->cache_key)->where('stage', 'COMPLETE')
                ->where('expires_at', '>', now())->whereNotNull('workspace')->first();
            if ($cached) {
                $analysis->workspace = $cached->workspace;
                $analysis->save();
                $analysis->publish('COMPLETE', 100, 'Résultat retrouvé dans l’historique.', true);
                return;
            }
            $analysis->publish('PARSING', 18, 'Lecture des déclarations Java…');
            $workspace = $engine->run([
                'operation' => 'analyze', 'path' => Storage::disk('local')->path($upload),
                'filename' => $analysis->filename,
            ], function (array $event) use ($analysis) {
                $stage = $event['stage'] === 'PARSING' ? 'PARSING' : 'RESOLVING';
                $analysis->publish($stage, max(18, min(96, (int) $event['percent'])),
                    $stage === 'PARSING' ? 'Lecture des déclarations Java…' : 'Résolution des appels de méthode…');
            });
            $analysis->publish('SAVING', 97, 'Enregistrement du rapport…');
            $analysis->workspace = $workspace;
            $analysis->save();
            $analysis->publish('COMPLETE', 100, 'Analyse terminée.');
        } catch (EngineException $error) {
            $events = $analysis->events;
            $analysis->publish('FAILED', end($events)['percent'], $error->getMessage());
        } catch (\Throwable $error) {
            report($error);
            $analysis->publish('FAILED', 0, 'L’analyse n’a pas pu aboutir.');
        } finally {
            if ($upload) {
                Storage::disk('local')->delete($upload);
                $analysis->forceFill(['upload_path' => null])->save();
            }
        }
    }

    public function failed(?\Throwable $error): void
    {
        $analysis = Analysis::find($this->analysisId);
        if ($analysis && !in_array($analysis->stage, ['COMPLETE', 'FAILED'])) {
            if ($analysis->upload_path) {
                Storage::disk('local')->delete($analysis->upload_path);
            }
            $analysis->upload_path = null;
            $analysis->publish('FAILED', 0, 'La tâche d’analyse a été interrompue.');
        }
    }
}
