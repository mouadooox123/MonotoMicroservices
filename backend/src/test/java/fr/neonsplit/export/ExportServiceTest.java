package fr.neonsplit.export;

import fr.neonsplit.analysis.JavaSourceAnalyzer;
import fr.neonsplit.ingestion.SourceBundle;
import fr.neonsplit.ingestion.UploadKind;
import fr.neonsplit.metrics.MetricEngine;
import fr.neonsplit.proposals.ProposalEngine;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipInputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ExportServiceTest {
    @Test
    void zipContainsProjectsAndReportAndIsRestrictedToItsOwner() throws Exception {
        var source = new SourceBundle.SourceFile("Pricing.java",
                "package demo; public class Pricing { public int price() { return 2; } }".getBytes(StandardCharsets.UTF_8));
        var workspace = new JavaSourceAnalyzer().analyzeWorkspace(
                new SourceBundle(List.of(source), List.of()), UploadKind.JAVA, progress -> {});
        var scenario = new ProposalEngine(new MetricEngine()).scenario(workspace.graph(), "A", Map.of());
        var exports = new ExportService(new CompilerQueue(), new ObjectMapper());
        UUID owner = UUID.randomUUID();
        try {
            var start = exports.start(owner, workspace, scenario);
            var deadline = Instant.now().plus(Duration.ofSeconds(30));
            ExportService.Status status = exports.status(owner, start.id());
            while (!status.state().equals("READY") && !status.state().equals("FAILED") && Instant.now().isBefore(deadline)) {
                Thread.sleep(50);
                status = exports.status(owner, start.id());
            }
            assertThat(status.state()).isEqualTo("READY");
            assertThat(status.services()).hasSize(1);
            assertThatThrownBy(() -> exports.download(UUID.randomUUID(), start.id()))
                    .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
            var entries = new HashSet<String>();
            String generatedMain = null;
            try (var zip = new ZipInputStream(new ByteArrayInputStream(exports.download(owner, start.id())))) {
                java.util.zip.ZipEntry entry;
                while ((entry = zip.getNextEntry()) != null) {
                    entries.add(entry.getName());
                    if (entry.getName().endsWith("/ServiceApplication.java")) {
                        generatedMain = new String(zip.readAllBytes(), StandardCharsets.UTF_8);
                    }
                }
            }
            assertThat(entries).contains("docker-compose.yml", "rapport-migration.pdf", "RAPPORT-MIGRATION.txt",
                    "api-gateway/pom.xml");
            assertThat(entries).anyMatch(path -> path.endsWith("/src/main/java/demo/Pricing.java"));
            assertThat(entries).anyMatch(path -> path.endsWith("/openapi.json"));
            assertThat(generatedMain).contains("package fr.neonsplit.generated.")
                    .contains("scanBasePackages = {\"demo\"}").doesNotContain("__NEONSPLIT_PACKAGE__");
        } finally {
            exports.shutdown();
        }
    }
}
