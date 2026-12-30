<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Analysis extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['events' => 'array', 'workspace' => 'array', 'expires_at' => 'datetime'];
    }

    public function publish(string $stage, int $percent, string $message, bool $cacheHit = false): void
    {
        $events = $this->events ?? [];
        $last = end($events);
        if ($last && $last['stage'] === $stage && $last['percent'] === $percent) {
            return;
        }
        $events[] = ['id' => count($events) + 1, 'stage' => $stage, 'percent' => $percent,
            'message' => $message, 'cacheHit' => $cacheHit];
        $this->forceFill(['events' => $events, 'stage' => $stage])->save();
    }
}
