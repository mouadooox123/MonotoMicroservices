<?php

namespace Tests\Feature;

use App\Jobs\AnalyzeUpload;
use App\Models\Analysis;
use App\Services\AnalysisEngine;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class AnalysisApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_upload_queues_work_without_running_uploaded_code(): void
    {
        Queue::fake();
        Storage::fake('local');
        $response = $this->post('/api/analyses', ['file' => UploadedFile::fake()->createWithContent('Pricing.java', 'class Pricing {}')]);
        $response->assertStatus(202)->assertJsonStructure(['id', 'eventsUrl', 'resultUrl']);
        Queue::assertPushed(AnalyzeUpload::class);
        $analysis = Analysis::findOrFail($response->json('id'));
        $this->assertSame('QUEUED', $analysis->stage);
        $this->assertSame(1, count($analysis->events));
        Storage::disk('local')->assertExists($analysis->upload_path);
        $this->assertNotNull($response->getCookie('neonsplit_session', false));
    }

    public function test_results_and_sources_require_the_owning_session(): void
    {
        $owner = (string) Str::uuid();
        $analysis = $this->completed($owner);
        $this->getJson('/api/analyses/'.$analysis->id.'/result')->assertNotFound();
        $this->withCredentials();
        $this->withUnencryptedCookie('neonsplit_session', (string) Str::uuid())
            ->getJson('/api/analyses/'.$analysis->id.'/graph')->assertNotFound();
        $this->withUnencryptedCookie('neonsplit_session', $owner)
            ->getJson('/api/analyses/'.$analysis->id.'/source?path=../.env')->assertNotFound();
        $this->withUnencryptedCookie('neonsplit_session', $owner)
            ->getJson('/api/analyses/'.$analysis->id.'/source?path=Pricing.java')
            ->assertOk()->assertJsonPath('text', 'class Pricing {}');
    }

    public function test_job_reuses_cache_and_removes_temporary_upload(): void
    {
        Storage::fake('local');
        $owner = (string) Str::uuid();
        $cached = $this->completed($owner);
        Storage::disk('local')->put('uploads/a.upload', 'class Pricing {}');
        $job = Analysis::create([
            'id' => (string) Str::uuid(), 'owner_id' => $owner, 'cache_key' => $cached->cache_key,
            'filename' => 'Pricing.java', 'upload_path' => 'uploads/a.upload', 'events' => [], 'expires_at' => now()->addDay(),
        ]);
        $job->publish('QUEUED', 0, 'En attente.');
        $engine = $this->mock(AnalysisEngine::class);
        $engine->shouldNotReceive('run');
        (new AnalyzeUpload($job->id))->handle($engine);
        $job->refresh();
        $this->assertSame('COMPLETE', $job->stage);
        $this->assertSame($cached->workspace, $job->workspace);
        $events = $job->events;
        $this->assertTrue(end($events)['cacheHit']);
        Storage::disk('local')->assertMissing('uploads/a.upload');
        $this->assertNull($job->upload_path);
    }

    public function test_invalid_format_and_expired_result_are_rejected(): void
    {
        $this->withCredentials();
        $this->postJson('/api/analyses', [])->assertUnprocessable();
        $this->post('/api/analyses', ['file' => UploadedFile::fake()->createWithContent('run.php', '<?php echo 1;')])
            ->assertUnprocessable();
        $owner = (string) Str::uuid();
        $analysis = $this->completed($owner);
        $analysis->forceFill(['expires_at' => now()->subMinute()])->save();
        $this->withUnencryptedCookie('neonsplit_session', $owner)
            ->getJson('/api/analyses/'.$analysis->id.'/result')->assertNotFound();
    }

    private function completed(string $owner): Analysis
    {
        return Analysis::create([
            'id' => (string) Str::uuid(), 'owner_id' => $owner, 'cache_key' => hash('sha256', 'fixture'),
            'filename' => 'Pricing.java', 'stage' => 'COMPLETE', 'events' => [],
            'workspace' => ['report' => [], 'graph' => [], 'sources' => ['Pricing.java' => 'class Pricing {}']],
            'expires_at' => now()->addDay(),
        ]);
    }
}
