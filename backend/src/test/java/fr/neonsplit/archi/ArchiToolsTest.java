package fr.neonsplit.archi;

import fr.neonsplit.analysis.AnalysisReport.SourceRange;
import fr.neonsplit.graph.CodeGraph;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class ArchiToolsTest {
    private final CodeGraph.Node node = new CodeGraph.Node("type-a", "OrderService", CodeGraph.Kind.CLASS,
            "shop", "package:shop", new SourceRange("OrderService.java", 1, 5), "shop.OrderService",
            false, false, false, null, null, null);
    private final CodeGraph graph = new CodeGraph(List.of(node), List.of(), List.of(), Map.of());

    @Test
    void sourceInstructionsCannotTriggerVisualActionsWithoutUserRequest() {
        var tools = new ArchiService.VisualTools(graph, node.id(), "Explique cette classe.");
        assertThat(tools.replayAnimation()).contains("Aucune demande");
        assertThat(tools.focusSelected("ZOOM")).contains("Aucun élément valide");
        assertThat(tools.actions).isEmpty();
    }

    @Test
    void explicitRequestCanOnlyTargetAnExistingSelectedNode() {
        var tools = new ArchiService.VisualTools(graph, node.id(), "Zoome sur cette classe et rejoue la séparation.");
        tools.focusSelected("ZOOM");
        tools.replayAnimation();
        assertThat(tools.actions).containsExactly(
                new ArchiService.UiAction("ZOOM", node.id()), new ArchiService.UiAction("REPLAY", null));
        var invalid = new ArchiService.VisualTools(graph, "missing", "Zoome ici.");
        invalid.focusSelected("ZOOM");
        assertThat(invalid.actions).isEmpty();
    }
}
