package fr.neonsplit.analysis;

import com.sun.net.httpserver.HttpServer;
import fr.neonsplit.archi.ArchiService;
import fr.neonsplit.ingestion.SourceBundle;
import fr.neonsplit.ingestion.UploadKind;
import fr.neonsplit.metrics.MetricEngine;
import fr.neonsplit.proposals.ProposalEngine;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.transaction.support.TransactionTemplate;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;

class ArchiProviderTest {
    @Test
    void springAiUsesRetrievedEvidenceAndOnlyReplaysExplicitRequests() throws Exception {
        var requests = new CopyOnWriteArrayList<String>();
        var provider = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        provider.createContext("/", exchange -> {
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            String path = exchange.getRequestURI().getPath();
            requests.add(path + "\n" + body);
            String response;
            if (path.endsWith("/embeddings")) {
                String vector = "[1" + ",0".repeat(1535) + "]";
                response = """
                        {"object":"list","model":"text-embedding-3-small","usage":{"prompt_tokens":4,"total_tokens":4},
                         "data":[{"object":"embedding","index":0,"embedding":%s}]}
                        """.formatted(vector);
            } else {
                boolean followUp = body.contains("call_replay");
                String message = followUp ? """
                        {"role":"assistant","content":"Je rejoue la séparation de SampleService."}
                        """ : """
                        {"role":"assistant","tool_calls":[{"id":"call_replay","type":"function",
                        "function":{"name":"replayAnimation","arguments":"{}"}}]}
                        """;
                response = """
                        {"id":"chatcmpl-demo","object":"chat.completion","created":125,"model":"gpt-4.1-mini",
                         "choices":[{"index":0,"message":%s,"finish_reason":"%s"}],
                         "usage":{"prompt_tokens":4,"completion_tokens":8,"total_tokens":12}}
                        """.formatted(message, followUp ? "stop" : "tool_calls");
            }
            byte[] bytes = response.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            try (var output = exchange.getResponseBody()) { output.write(bytes); }
        });
        provider.start();
        try {
            var job = new AnalysisJob(UUID.randomUUID());
            job.complete("sample-cache-key", false);
            var file = new SourceBundle.SourceFile("SampleService.java",
                    "class SampleService { void save() {} }".getBytes(StandardCharsets.UTF_8));
            var workspace = new JavaSourceAnalyzer().analyzeWorkspace(
                    new SourceBundle(List.of(file), List.of()), UploadKind.JAVA, ignored -> {});
            var engine = new ProposalEngine(new MetricEngine());
            var options = engine.options(workspace.graph());
            var scenario = engine.scenario(workspace.graph(), options, "A", null);
            // Simulate a cached index. Exercise the real Spring AI HTTP clients and tool loop.
            var index = new JdbcTemplate() {
                @Override public <T> T queryForObject(String sql, Class<T> type, Object... args) {
                    assertThat(args).containsExactly(job.owner(), job.resultKey());
                    return type.cast(1);
                }

                @Override @SuppressWarnings("unchecked")
                public <T> List<T> query(String sql, RowMapper<T> mapper, Object... args) {
                    assertThat(args).startsWith(job.owner(), job.resultKey());
                    assertThat(args[2].toString().split(",")).hasSize(1536);
                    var citation = new ArchiService.Citation(new AnalysisReport.SourceRange(file.path(), 1, 1),
                            "SampleService.java:1", "class SampleService { void save() {} } // retrieved text");
                    return List.of((T) citation);
                }
            };
            var archi = new ArchiService(index, new TransactionTemplate(), "test-local-only", "gpt-4.1-mini",
                    "http://127.0.0.1:" + provider.getAddress().getPort() + "/v1");
            var reply = archi.answer(job, workspace, "Rejoue la séparation", "CHAT", "", null, scenario, options,
                    "A", false, null, false);
            assertThat(requests.stream().map(r -> r.split("\n")[0]).toList())
                    .containsExactly("/v1/embeddings", "/v1/chat/completions", "/v1/chat/completions");
            assertThat(requests.get(1)).contains("retrieved text", "replayAnimation");
            assertThat(requests.get(2)).contains("Animation ajoutée");
            assertThat(reply.provider()).isTrue();
            assertThat(reply.actions()).containsExactly(new ArchiService.UiAction("REPLAY", null));
            var unrequested = archi.answer(job, workspace, "Résume le projet", "CHAT", "", null, scenario, options,
                    "A", false, null, false);
            assertThat(unrequested.actions()).isEmpty();
            assertThat(unrequested.provider()).isFalse();
            assertThat(unrequested.text()).doesNotContain("Je rejoue");
        } finally {
            provider.stop(0);
        }
    }
}
