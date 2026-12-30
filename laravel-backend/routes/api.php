<?php

use App\Http\Controllers\AnalysisController;
use App\Http\Controllers\ArchitectureController;
use Illuminate\Support\Facades\Route;

Route::get('/status', fn () => response()->json([
    'backend' => 'Laravel', 'engine' => 'Java CLI',
    'migration' => [
        'implemented' => ['upload', 'sse', 'cache', 'graph', 'proposals', 'metrics', 'what-if', 'blast', 'local-archi'],
        'pending' => ['generative-archi', 'export'],
    ],
]));
Route::post('/analyses', [AnalysisController::class, 'upload']);
Route::get('/analyses/{id}/events', [AnalysisController::class, 'events']);
Route::get('/analyses/{id}/result', [AnalysisController::class, 'result']);
Route::prefix('/analyses/{id}')->group(function () {
    Route::get('/graph', [ArchitectureController::class, 'graph']);
    Route::get('/proposals', [ArchitectureController::class, 'proposals']);
    Route::get('/source', [ArchitectureController::class, 'source']);
    Route::post('/scenario', [ArchitectureController::class, 'scenario']);
    Route::post('/blast', [ArchitectureController::class, 'blast']);
    Route::get('/archi/status', [ArchitectureController::class, 'archiStatus']);
    Route::post('/archi/chat', [ArchitectureController::class, 'chat']);
    Route::post('/export', function (\Illuminate\Http\Request $request, string $id) {
        AnalysisController::owned($request, $id);
        return response()->json([
            'message' => 'L’export Laravel est en cours de portage. La version Spring Boot sauvegardée conserve cette fonction.',
        ], 501);
    });
});
