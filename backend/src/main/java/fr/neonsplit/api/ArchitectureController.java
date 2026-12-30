package fr.neonsplit.api;

import fr.neonsplit.analysis.AnalysisJob;
import fr.neonsplit.analysis.AnalysisJobs;
import fr.neonsplit.analysis.Workspace;
import fr.neonsplit.archi.ArchiService;
import fr.neonsplit.export.ExportService;
import fr.neonsplit.graph.CodeGraph;
import fr.neonsplit.proposals.ProposalEngine;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/analyses/{id}")
public class ArchitectureController {
    public record SourceFile(String path, String text) {}
    public record Selection(String proposal, Map<String, String> moves, String failed) {}
    public record Question(String message, String mode, String history, String selectedNode, String proposal,
                           Map<String, String> moves, Boolean local, Integer defenseIndex, Boolean answering) {}
    private final AnalysisJobs jobs;
    private final ProposalEngine proposals;
    private final ArchiService archi;
    private final ExportService exports;

    public ArchitectureController(AnalysisJobs jobs, ProposalEngine proposals, ArchiService archi, ExportService exports) {
        this.jobs = jobs;
        this.proposals = proposals;
        this.archi = archi;
        this.exports = exports;
    }

    @GetMapping("/graph")
    ResponseEntity<CodeGraph> graph(@PathVariable UUID id, @CookieValue(value = AnalysisController.SESSION_COOKIE,
            required = false) String cookie) {
        return response(workspace(id, cookie).graph());
    }

    @GetMapping("/proposals")
    ResponseEntity<ProposalEngine.Options> proposals(@PathVariable UUID id, @CookieValue(value = AnalysisController.SESSION_COOKIE,
            required = false) String cookie) {
        return response(proposals.options(workspace(id, cookie).graph()));
    }

    @GetMapping("/source")
    ResponseEntity<SourceFile> source(@PathVariable UUID id, @CookieValue(value = AnalysisController.SESSION_COOKIE,
            required = false) String cookie, @RequestParam String path) {
        String source = workspace(id, cookie).sources().get(path);
        if (source == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "La source n’est pas disponible.");
        return response(new SourceFile(path, source));
    }

    @PostMapping("/scenario")
    ResponseEntity<ProposalEngine.Scenario> scenario(@PathVariable UUID id, @CookieValue(value = AnalysisController.SESSION_COOKIE,
            required = false) String cookie, @RequestBody Selection selection) {
        return response(proposals.scenario(workspace(id, cookie).graph(), selection.proposal(), selection.moves()));
    }

    @PostMapping("/blast")
    ResponseEntity<ProposalEngine.Blast> blast(@PathVariable UUID id, @CookieValue(value = AnalysisController.SESSION_COOKIE,
            required = false) String cookie, @RequestBody Selection selection) {
        var graph = workspace(id, cookie).graph();
        var scenario = proposals.scenario(graph, selection.proposal(), selection.moves());
        return response(proposals.blast(graph, scenario, selection.failed()));
    }

    @GetMapping("/archi/status")
    ResponseEntity<ArchiService.Status> archiStatus(@PathVariable UUID id,
            @CookieValue(value = AnalysisController.SESSION_COOKIE, required = false) String cookie) {
        job(id, cookie);
        return response(archi.status());
    }

    @PostMapping("/archi/chat")
    ResponseEntity<ArchiService.Reply> archiChat(@PathVariable UUID id,
            @CookieValue(value = AnalysisController.SESSION_COOKIE, required = false) String cookie,
            @RequestBody Question question) {
        var job = job(id, cookie);
        var workspace = jobs.workspace(job);
        var options = proposals.options(workspace.graph());
        String strategy = question.proposal() != null ? question.proposal()
                : options.recommendedId() == null ? "A" : options.recommendedId();
        var scenario = proposals.scenario(workspace.graph(), options, strategy, question.moves());
        return response(archi.answer(job, workspace, question.message(), question.mode(), question.history(),
                question.selectedNode(), scenario, options, strategy, Boolean.TRUE.equals(question.local()),
                question.defenseIndex(), Boolean.TRUE.equals(question.answering())));
    }

    @PostMapping("/export")
    ResponseEntity<ExportService.Status> export(@PathVariable UUID id,
            @CookieValue(value = AnalysisController.SESSION_COOKIE, required = false) String cookie,
            @RequestBody Selection selection) {
        var job = job(id, cookie);
        var workspace = jobs.workspace(job);
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(exports.start(job.owner(), workspace,
                proposals.scenario(workspace.graph(), selection.proposal(), selection.moves())));
    }

    @GetMapping("/exports/{exportId}")
    ResponseEntity<ExportService.Status> exportStatus(@PathVariable UUID id, @PathVariable UUID exportId,
            @CookieValue(value = AnalysisController.SESSION_COOKIE, required = false) String cookie) {
        return response(exports.status(job(id, cookie).owner(), exportId));
    }

    @GetMapping(value = "/exports/{exportId}/download", produces = "application/zip")
    ResponseEntity<byte[]> download(@PathVariable UUID id, @PathVariable UUID exportId,
            @CookieValue(value = AnalysisController.SESSION_COOKIE, required = false) String cookie) {
        byte[] archive = exports.download(job(id, cookie).owner(), exportId);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.parseMediaType("application/zip"))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"neonsplit-migration.zip\"").body(archive);
    }

    AnalysisJob job(UUID id, String cookie) {
        return jobs.find(id, AnalysisController.parseOwner(cookie));
    }

    Workspace workspace(UUID id, String cookie) {
        return jobs.workspace(job(id, cookie));
    }

    static <T> ResponseEntity<T> response(T contents) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(contents);
    }
}
