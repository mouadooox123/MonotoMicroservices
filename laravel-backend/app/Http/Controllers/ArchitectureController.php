<?php

namespace App\Http\Controllers;

use App\Services\AnalysisEngine;
use Illuminate\Http\Request;

class ArchitectureController extends Controller
{
    public function __construct(private readonly AnalysisEngine $engine) {}

    private function workspace(Request $request, string $id): array
    {
        $analysis = AnalysisController::owned($request, $id);
        abort_unless($analysis->workspace !== null, 409, 'Attendez la fin de l’analyse.');
        return $analysis->workspace;
    }

    private function run(Request $request, string $id, string $operation)
    {
        $workspace = $this->workspace($request, $id);
        $validated = $request->validate([
            'proposal' => ['nullable', 'in:A,B,C'], 'moves' => ['nullable', 'array', 'max:500'],
            'moves.*' => ['string', 'max:200'], 'failed' => ['nullable', 'string', 'max:200'],
            'message' => [$operation === 'chat' ? 'required' : 'nullable', 'string', 'max:2000'],
            'mode' => ['nullable', 'in:CHAT,DEFENSE,DEBATE'], 'selectedNode' => ['nullable', 'string', 'max:1500'],
            'defenseIndex' => ['nullable', 'integer', 'min:0', 'max:50'], 'answering' => ['nullable', 'boolean'],
            'history' => ['nullable', 'string', 'max:4000'],
        ]);
        $validated['moves'] = (object) ($validated['moves'] ?? []);
        $validated['mode'] ??= 'CHAT';
        unset($validated['history']);
        $result = $this->engine->run([...$validated, 'operation' => $operation, 'workspace' => $workspace]);
        return response()->json($result)->header('Cache-Control', 'no-store');
    }

    public function graph(Request $request, string $id)
    {
        return response()->json($this->workspace($request, $id)['graph'])->header('Cache-Control', 'no-store');
    }

    public function proposals(Request $request, string $id) { return $this->run($request, $id, 'proposals'); }
    public function scenario(Request $request, string $id) { return $this->run($request, $id, 'scenario'); }
    public function blast(Request $request, string $id) { return $this->run($request, $id, 'blast'); }
    public function chat(Request $request, string $id) { return $this->run($request, $id, 'chat'); }

    public function source(Request $request, string $id)
    {
        $path = $request->query('path');
        $sources = $this->workspace($request, $id)['sources'];
        abort_unless(is_string($path) && array_key_exists($path, $sources), 404);
        return response()->json(['path' => $path, 'text' => $sources[$path]])->header('Cache-Control', 'no-store');
    }

    public function archiStatus(Request $request, string $id)
    {
        AnalysisController::owned($request, $id);
        return response()->json(['configured' => false,
            'message' => 'Analyse locale disponible. Le mode génératif sera porté dans une prochaine étape Laravel.']);
    }
}
