package fr.neonsplit.proposals;

import fr.neonsplit.analysis.AnalysisReport.SourceRange;
import fr.neonsplit.graph.CodeGraph;
import fr.neonsplit.metrics.MetricEngine;
import fr.neonsplit.analysis.JavaSourceAnalyzer;
import fr.neonsplit.ingestion.SourceBundle;
import fr.neonsplit.ingestion.UploadKind;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static fr.neonsplit.graph.CodeGraph.*;

class ProposalEngineTest {
    private final ProposalEngine engine = new ProposalEngine(new MetricEngine());

    @Test
    void missingEntitiesDoNotProduceADataOwnershipScore() {
        var first = node("a", "catalog", Kind.CLASS);
        var second = node("b", "orders", Kind.CLASS);
        var edge = new Edge("ab", "a", "b", Relation.CALL, first.source());
        var graph = new CodeGraph(List.of(first, second), List.of(edge), List.of(), Map.of("a", 1, "b", 1));

        var firstRun = engine.options(graph);
        var secondRun = engine.options(graph);

        assertThat(firstRun).isEqualTo(secondRun);
        var data = firstRun.proposals().get(1);
        assertThat(data.score()).isNull();
        assertThat(data.method()).contains("Aucune entité JPA");
        assertThat(firstRun.recommendedId()).isNotEqualTo("B");
    }

    @Test
    void isolatedClassDoesNotProduceAnInventedRecommendation() {
        var only = node("a", "demo", Kind.CLASS);
        var graph = new CodeGraph(List.of(only), List.of(), List.of(), Map.of("a", 1));

        var options = engine.options(graph);

        assertThat(options.recommendedId()).isNull();
        assertThat(options.proposals()).allMatch(proposal -> proposal.score() == null);
    }

    private Node node(String id, String pkg, Kind kind) {
        return new Node(id, id, kind, pkg, "package:" + pkg, new SourceRange(id + ".java", 1, 1),
                pkg + "." + id, false, false, false, null, null, null);
    }

    @Test
    void technicalLayersUseRepeatedFamiliesAndDoNotMergeLeidenCommunities() {
        var nodes = List.of(node("OrderService", "shop.services", Kind.CLASS), node("OrderController", "shop.web", Kind.CLASS),
                node("ProductService", "shop.services", Kind.CLASS), node("ProductController", "shop.web", Kind.CLASS));
        var graph = new CodeGraph(nodes, List.of(
                new Edge("a", "OrderController", "OrderService", Relation.CALL, nodes.get(1).source()),
                new Edge("b", "ProductController", "ProductService", Relation.CALL, nodes.get(3).source())), List.of(), Map.of());
        var options = engine.options(graph);
        assertThat(options.proposals().getFirst().services()).extracting(ProposalEngine.Service::name)
                .containsExactly("Order", "Product");
        assertThat(options.proposals().getLast().services()).extracting(ProposalEngine.Service::name)
                .containsExactly("Order", "Product");
        assertThat(options.justification()).contains("A et C regroupent exactement les mêmes types", "égalité");
    }

    @Test
    void isolatedLauncherIsVisibleButDoesNotCreateAServiceAndUserLogicIsPreserved() {
        String run = """
                package shop;
                import org.springframework.boot.SpringApplication;
                import org.springframework.boot.autoconfigure.SpringBootApplication;
                @SpringBootApplication public class ShopApplication {
                    public static void main(String[] args) { SpringApplication.run(ShopApplication.class, args); }
                }
                """;
        var files = List.of(new SourceBundle.SourceFile("ShopApplication.java", run.getBytes()),
                new SourceBundle.SourceFile("RealApplication.java", run.replace("ShopApplication", "RealApplication")
                        .replace("SpringApplication.run", "prepare(); SpringApplication.run").getBytes()),
                new SourceBundle.SourceFile("Item.java", "package shop.catalog; class Item {}".getBytes()));
        var graph = new JavaSourceAnalyzer().analyzeWorkspace(new SourceBundle(files, List.of()), UploadKind.ZIP, ignored -> {}).graph();
        var launchers = graph.nodes().stream().filter(Node::bootstrap).toList();
        assertThat(launchers).extracting(Node::label).containsExactly("ShopApplication");
        var options = engine.options(graph);
        assertThat(options.justification()).contains("lanceurs Spring Boot");
        for (var p : options.proposals()) {
            assertThat(p.assignment()).hasSize(2).doesNotContainKey(launchers.getFirst().id());
            var scenario = engine.scenario(graph, options, p.id(), Map.of());
            assertThat(scenario.metrics().after()).isEqualTo(p.metrics());
            assertThat(scenario.metrics().before().units()).extracting(u -> u.types()).containsExactlyInAnyOrder(1, 1);
        }
    }
}
