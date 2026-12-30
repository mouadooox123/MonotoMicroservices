package fr.neonsplit.api;

import fr.neonsplit.analysis.AnalysisJob;
import fr.neonsplit.analysis.AnalysisJobs;
import fr.neonsplit.analysis.AnalysisReport;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

@RestController
@RequestMapping("/api/analyses")
public class AnalysisController {
    static final String SESSION_COOKIE = "neonsplit_session";
    private final AnalysisJobs jobs;
    private final ObjectMapper json;

    public AnalysisController(AnalysisJobs jobs, ObjectMapper json) {
        this.jobs = jobs;
        this.json = json;
    }

    public record AcceptedAnalysis(UUID id, String eventsUrl, String resultUrl) {}

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<AcceptedAnalysis> upload(@RequestParam("file") MultipartFile file,
            @CookieValue(value = SESSION_COOKIE, required = false) String cookie, HttpServletRequest request)
            throws IOException {
        UUID existingOwner = parseOwner(cookie);
        UUID owner = existingOwner == null ? UUID.randomUUID() : existingOwner;
        AnalysisJob job = jobs.submit(file, owner);
        String resource = "/api/analyses/" + job.id();
        var response = ResponseEntity.accepted().cacheControl(CacheControl.noStore());
        if (existingOwner == null) {
            var session = ResponseCookie.from(SESSION_COOKIE, owner.toString())
                    .httpOnly(true).sameSite("Strict").secure(request.isSecure()).path("/api").build();
            response.header(HttpHeaders.SET_COOKIE, session.toString());
        }
        return response.body(new AcceptedAnalysis(job.id(), resource + "/events", resource + "/result"));
    }

    @GetMapping(value = "/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public ResponseEntity<StreamingResponseBody> events(@PathVariable UUID id,
            @CookieValue(value = SESSION_COOKIE, required = false) String cookie,
            @RequestHeader(value = "Last-Event-ID", defaultValue = "0") int cursor) {
        AnalysisJob job = jobs.find(id, parseOwner(cookie));
        if (cursor < 0 || cursor > job.latest().id()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Identifiant d’événement invalide.");
        }
        return ResponseEntity.ok()
                .contentType(new MediaType(MediaType.TEXT_EVENT_STREAM, StandardCharsets.UTF_8))
                .header(HttpHeaders.CACHE_CONTROL, "no-store, no-transform")
                .header("X-Accel-Buffering", "no")
                .body(output -> writeEvents(job, cursor, output));
    }

    @GetMapping("/{id}/result")
    public ResponseEntity<AnalysisReport> result(@PathVariable UUID id,
            @CookieValue(value = SESSION_COOKIE, required = false) String cookie) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(jobs.result(jobs.find(id, parseOwner(cookie))));
    }

    private void writeEvents(AnalysisJob job, int cursor, OutputStream output) throws IOException {
        try {
            while (true) {
                var updates = job.eventsAfter(cursor);
                for (var event : updates) {
                    String frame = "id: " + event.id() + "\ndata: " + json.writeValueAsString(event) + "\n\n";
                    output.write(frame.getBytes(StandardCharsets.UTF_8));
                    output.flush();
                    cursor = event.id();
                }
                if (job.latest().terminal() && cursor >= job.latest().id()) {
                    return;
                }
                if (updates.isEmpty()) {
                    output.write(": suivi\n\n".getBytes(StandardCharsets.UTF_8));
                    output.flush();
                }
            }
        } catch (InterruptedException disconnected) {
            Thread.currentThread().interrupt();
        }
    }

    static UUID parseOwner(String cookie) {
        if (cookie != null) {
            try {
                return UUID.fromString(cookie);
            } catch (IllegalArgumentException invalid) {
                return null;
            }
        }
        return null;
    }
}
