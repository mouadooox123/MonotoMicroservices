<?php

return [
    'engine_jar' => env('NEONSPLIT_ENGINE_JAR') ?: base_path('../analysis-engine/target/analysis-engine.jar'),
    'java_bin' => env('NEONSPLIT_JAVA_BIN', 'java'),
    'engine_version' => 'standalone-v1',
    'engine_timeout' => 150,
    'max_upload_bytes' => 16 * 1024 * 1024,
    'max_pending' => 6,
];
