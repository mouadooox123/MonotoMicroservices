<?php

namespace App\Http\Controllers;

use App\Jobs\AnalyzeUpload;
use App\Models\Analysis;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class AnalysisController extends Controller
{
    public static function owned(Request $request, string $id): Analysis
    {
        $owner = $request->cookie('neonsplit_session');
        abort_unless(Str::isUuid($id) && is_string($owner) && Str::isUuid($owner), 404);
        return Analysis::whereKey($id)->where('owner_id', $owner)->where('expires_at', '>', now())->firstOrFail();
    }

    public function upload(Request $request)
    {
        $request->validate(['file' => ['required', 'file', 'max:16384']]);
        $file = $request->file('file');
        $name = basename(str_replace('\\', '/', $file->getClientOriginalName()));
        abort_unless(preg_match('/\.(java|zip)$/i', $name) && strlen($name) <= 255
            && !preg_match('/[:\x00-\x1f]/', $name), 422, 'Sélectionnez un fichier .java ou .zip.');
        abort_unless($file->getSize() > 0, 422, 'Le fichier est vide.');
        $owner = $request->cookie('neonsplit_session');
        $owner = is_string($owner) && Str::isUuid($owner) ? $owner : (string) Str::uuid();
        $kind = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        $digest = hash_init('sha256');
        hash_update($digest, config('neonsplit.engine_version')."\0".$kind."\0".($kind === 'java' ? $name : '')."\0");
        hash_update_file($digest, $file->getRealPath());
        $key = hash_final($digest);
        $analysis = Cache::lock('neonsplit-analysis-capacity', 10)->block(3, function () use ($file, $owner, $key, $name) {
            abort_if(Analysis::whereNotIn('stage', ['COMPLETE', 'FAILED'])->where('expires_at', '>', now())->count()
                >= config('neonsplit.max_pending'), 503, 'La file d’analyse est pleine.');
            $id = (string) Str::uuid();
            $path = $file->storeAs('uploads', $id.'.upload', 'local');
            try {
                $analysis = Analysis::create([
                    'id' => $id, 'owner_id' => $owner, 'cache_key' => $key, 'filename' => $name,
                    'upload_path' => $path, 'events' => [], 'expires_at' => now()->addDay(),
                ]);
                $analysis->publish('QUEUED', 0, 'Analyse en attente.');
                AnalyzeUpload::dispatch($id);
                return $analysis;
            } catch (\Throwable $error) {
                Storage::disk('local')->delete($path);
                if (isset($analysis)) $analysis->delete();
                throw $error;
            }
        });
        $base = '/api/analyses/'.$analysis->id;
        return response()->json(['id' => $analysis->id, 'eventsUrl' => $base.'/events', 'resultUrl' => $base.'/result'], 202)
            ->header('Cache-Control', 'no-store')
            ->cookie(cookie('neonsplit_session', $owner, 0, '/api', null, $request->isSecure(), true, false, 'strict'));
    }

    public function events(Request $request, string $id)
    {
        $analysis = self::owned($request, $id);
        $raw = $request->header('Last-Event-ID', '0');
        abort_unless(ctype_digit($raw) && (int) $raw <= count($analysis->events), 400, 'Curseur invalide.');
        $cursor = (int) $raw;
        return response()->stream(function () use ($analysis, $cursor) {
            $deadline = microtime(true) + 185;
            while (!connection_aborted() && microtime(true) < $deadline) {
                $analysis->refresh();
                foreach ($analysis->events as $event) {
                    if ($event['id'] <= $cursor) continue;
                    echo 'id: '.$event['id']."\ndata: ".json_encode($event, JSON_UNESCAPED_UNICODE)."\n\n";
                    $cursor = $event['id'];
                }
                if (ob_get_level()) @ob_flush();
                flush();
                if (in_array($analysis->stage, ['COMPLETE', 'FAILED'])) return;
                echo ": suivi\n\n";
                usleep(250000);
            }
        }, 200, ['Content-Type' => 'text/event-stream; charset=UTF-8', 'Cache-Control' => 'no-store, no-transform',
            'X-Accel-Buffering' => 'no']);
    }

    public function result(Request $request, string $id)
    {
        $analysis = self::owned($request, $id);
        abort_unless($analysis->workspace !== null, 409, 'Le résultat n’est pas disponible.');
        return response()->json($analysis->workspace['report'])->header('Cache-Control', 'no-store');
    }
}
