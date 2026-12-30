package fr.neonsplit.analysis;

import fr.neonsplit.graph.CodeGraph;
import java.util.Map;

public record Workspace(AnalysisReport report, CodeGraph graph, Map<String, String> sources) {}
