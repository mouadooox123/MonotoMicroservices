<?php

namespace App\Services;

use Symfony\Component\Process\Process;

class AnalysisEngine
{
    public function run(array $request, ?callable $progress = null): array
    {
        $jar = config('neonsplit.engine_jar');
        if (!is_file($jar)) {
            throw new EngineException('Le moteur Java doit être construit avant de lancer une analyse.');
        }
        // Fixed executable and argument list. User input only travels as JSON on stdin.
        $process = new Process([config('neonsplit.java_bin'), '-Xmx384m', '-jar', $jar]);
        if (isset($request['workspace'])) {
            $request['workspace']['graph']['lcom'] = (object) $request['workspace']['graph']['lcom'];
            $request['workspace']['sources'] = (object) $request['workspace']['sources'];
        }
        $process->setInput(json_encode($request, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
        $process->setTimeout(config('neonsplit.engine_timeout'));
        $buffer = '';
        $result = null;
        $failure = null;
        try {
            $process->run(function (string $type, string $chunk) use (&$buffer, &$result, &$failure, $progress) {
                if ($type !== Process::OUT) {
                    return;
                }
                $buffer .= $chunk;
                while (($newline = strpos($buffer, "\n")) !== false) {
                    $line = trim(substr($buffer, 0, $newline));
                    $buffer = substr($buffer, $newline + 1);
                    if ($line === '') {
                        continue;
                    }
                    $frame = json_decode($line, true, 512, JSON_THROW_ON_ERROR);
                    match ($frame['type'] ?? '') {
                        'result' => $result = $frame['data'],
                        'error' => $failure = $frame['data'],
                        'progress' => $progress ? $progress($frame['data']) : null,
                        default => null,
                    };
                }
            });
        } catch (\Throwable $error) {
            throw new EngineException('Le moteur Java n’a pas répondu correctement dans le délai.');
        }
        if ($failure) {
            throw new EngineException($failure['message'], ($failure['code'] ?? '') === 'INVALID_INPUT' ? 400 : 503);
        }
        if (!$process->isSuccessful() || !is_array($result)) {
            throw new EngineException('Le moteur Java n’a pas fourni de résultat exploitable.');
        }

        return $result;
    }
}
