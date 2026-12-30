<?php
require __DIR__.'/../../laravel-backend/vendor/autoload.php';
$app = require __DIR__.'/../../laravel-backend/bootstrap/app.php';
$app->make(\Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$last = \App\Models\Analysis::latest()->first();
echo json_encode($last?->events, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), "\n";
