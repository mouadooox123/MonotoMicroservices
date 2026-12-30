package fr.neonsplit.analysis;

import fr.neonsplit.ingestion.SourceBundle;
import fr.neonsplit.ingestion.UploadKind;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class JavaSourceAnalyzerTest {
    private final JavaSourceAnalyzer analyzer = new JavaSourceAnalyzer();

    @Test
    void reportsDeclarationsSourceLinesAndIncompleteResolution() {
        var file = source("Order.java", """
                package shop;
                class Order {
                    Order() {}
                    String summary() { return format(); }
                    String format() { return Missing.lookup(); }
                }
                """);

        AnalysisReport report = analyzer.analyze(new SourceBundle(List.of(file), List.of()), UploadKind.JAVA, ignored -> {});

        assertThat(report.parsedFiles()).isEqualTo(1);
        assertThat(report.typeCount()).isEqualTo(1);
        assertThat(report.methodCount()).isEqualTo(2);
        assertThat(report.resolvedCalls()).isEqualTo(1);
        assertThat(report.unresolvedCalls()).isEqualTo(1);
        assertThat(report.limitations()).anyMatch(text -> text.contains("Fichier isolé"));
        var type = report.types().getFirst();
        assertThat(type.source()).isEqualTo(new AnalysisReport.SourceRange("Order.java", 2, 6));
        var call = type.methods().get(1).calls().getFirst();
        assertThat(call.target()).isEqualTo("shop.Order.format()");
        assertThat(call.targetTypeId()).isEqualTo(type.id());
        assertThat(call.source().startLine()).isEqualTo(4);
    }

    @Test
    void resolvesCallsBetweenSourcesAndKeepsSyntaxDiagnostics() {
        var a = source("A.java", "package sample; class A { int value() { return new B().value(); } }");
        var b = source("B.java", "package sample; class B { int value() { return 5; } }");
        var broken = source("Broken.java", "package sample; class Broken { void method( ");

        var report = analyzer.analyze(new SourceBundle(List.of(a, b, broken), List.of("pom.xml")),
                UploadKind.ZIP, ignored -> {});

        assertThat(report.sourceFiles()).isEqualTo(3);
        assertThat(report.parsedFiles()).isEqualTo(2);
        assertThat(report.diagnostics()).isNotEmpty().allMatch(problem -> problem.source().file().equals("Broken.java"));
        assertThat(report.types().getFirst().methods().getFirst().calls().getFirst().target())
                .isEqualTo("sample.B.value()");
    }

    @Test
    void understandsJava25CompactSources() {
        var file = source("Greeting.java", """
                void main() {
                    IO.println("Bonjour");
                }
                """);

        var report = analyzer.analyze(new SourceBundle(List.of(file), List.of()), UploadKind.JAVA, ignored -> {});

        assertThat(report.parsedFiles()).isEqualTo(1);
    }

    private SourceBundle.SourceFile source(String path, String text) {
        return new SourceBundle.SourceFile(path, text.getBytes(StandardCharsets.UTF_8));
    }
}
