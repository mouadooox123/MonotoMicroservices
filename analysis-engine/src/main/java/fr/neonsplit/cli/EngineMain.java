package fr.neonsplit.cli;

import fr.neonsplit.analysis.JavaSourceAnalyzer;
import fr.neonsplit.analysis.Workspace;
import fr.neonsplit.archi.LocalArchi;
import fr.neonsplit.ingestion.ArchiveReader;
import fr.neonsplit.ingestion.UploadKind;
import fr.neonsplit.metrics.MetricEngine;
import fr.neonsplit.proposals.ProposalEngine;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Path;
import java.util.Map;

/** One server-owned request on stdin, NDJSON progress and one result on stdout. */
public final class EngineMain {
    public record Request(String operation, String path, String filename, Workspace workspace, String proposal,
            Map<String, String> moves, String failed, String message, String mode, String selectedNode,
            Integer defenseIndex, Boolean answering) {}
    private static final ObjectMapper JSON = new ObjectMapper();

    private static void emit(String type, Object data) {
        System.out.println(JSON.writeValueAsString(Map.of("type", type, "data", data)));
        System.out.flush();
    }

    public static Object execute(Request request) throws Exception {
        if (request == null || request.operation() == null) throw new IllegalArgumentException("Opération absente.");
        if (request.operation().equals("analyze")) {
            if (request.path() == null || request.filename() == null) throw new IllegalArgumentException("Dépôt absent.");
            var kind = UploadKind.fromName(request.filename());
            var bundle = new ArchiveReader().read(Path.of(request.path()), kind, request.filename());
            return new JavaSourceAnalyzer().analyzeWorkspace(bundle, kind, percent ->
                    emit("progress", Map.of("percent", percent, "stage", percent < 54 ? "PARSING" : "RESOLVING")));
        }
        var workspace = request.workspace();
        if (workspace == null) throw new IllegalArgumentException("Résultat d’analyse absent.");
        var engine = new ProposalEngine(new MetricEngine());
        var options = engine.options(workspace.graph());
        if (request.operation().equals("proposals")) return options;
        String strategy = request.proposal() != null ? request.proposal() :
                options.recommendedId() == null ? "A" : options.recommendedId();
        var scenario = engine.scenario(workspace.graph(), options, strategy, request.moves());
        return switch (request.operation()) {
            case "scenario" -> scenario;
            case "blast" -> engine.blast(workspace.graph(), scenario, request.failed());
            case "chat" -> LocalArchi.answer(workspace, scenario, options, strategy, request.message(),
                    request.mode(), request.selectedNode(), request.defenseIndex(), Boolean.TRUE.equals(request.answering()));
            default -> throw new IllegalArgumentException("Opération inconnue.");
        };
    }

    public static void main(String[] args) {
        System.setOut(new java.io.PrintStream(System.out, true, java.nio.charset.StandardCharsets.UTF_8));
        try {
            var request = JSON.readValue(System.in, Request.class);
            emit("result", execute(request));
        } catch (IllegalArgumentException | fr.neonsplit.ingestion.InvalidUploadException invalid) {
            emit("error", Map.of("code", "INVALID_INPUT", "message", invalid.getMessage() == null ? "Requête invalide." : invalid.getMessage()));
            System.exit(2);
        } catch (Exception | StackOverflowError error) {
            if (Boolean.getBoolean("neonsplit.debug")) error.printStackTrace(System.err);
            emit("error", Map.of("code", "ANALYSIS_FAILED", "message", "L’analyse n’a pas pu aboutir."));
            System.exit(1);
        }
    }
}
