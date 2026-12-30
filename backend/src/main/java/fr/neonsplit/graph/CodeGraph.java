package fr.neonsplit.graph;

import fr.neonsplit.analysis.AnalysisReport.SourceRange;
import java.util.List;
import java.util.Map;

public record CodeGraph(List<Node> nodes, List<Edge> edges, List<List<String>> cycles, Map<String, Integer> lcom) {
    public enum Kind { PACKAGE, CLASS, ENTITY, ENDPOINT }
    public enum Relation { CONTAINS, TYPE_USE, INHERITS, CALL, MANAGES, READ, WRITE }
    public record Node(String id, String label, Kind kind, String packageName, String parentId,
                       SourceRange source, String detail, boolean cyclic, boolean concentrated, boolean abstractType,
                       String httpMethod, String httpPath, String table, boolean bootstrap) {
        public Node(String id, String label, Kind kind, String packageName, String parentId, SourceRange source,
                    String detail, boolean cyclic, boolean concentrated, boolean abstractType,
                    String httpMethod, String httpPath, String table) {
            this(id, label, kind, packageName, parentId, source, detail, cyclic, concentrated, abstractType,
                    httpMethod, httpPath, table, false);
        }
    }
    public record Edge(String id, String source, String target, Relation relation, SourceRange evidence) {}

    public static boolean isType(Node node) {
        return node.kind() == Kind.CLASS || node.kind() == Kind.ENTITY;
    }

    // Use the same population for both sides of a metrics comparison.
    public CodeGraph businessGraph() {
        var excluded = nodes.stream().filter(Node::bootstrap).map(Node::id).collect(java.util.stream.Collectors.toSet());
        if (excluded.isEmpty() || nodes.stream().noneMatch(n -> isType(n) && !n.bootstrap())) return this;
        var cohesion = new java.util.TreeMap<>(lcom);
        excluded.forEach(cohesion::remove);
        return new CodeGraph(nodes.stream().filter(n -> !excluded.contains(n.id())).toList(),
                edges.stream().filter(e -> !excluded.contains(e.source()) && !excluded.contains(e.target())).toList(),
                cycles, cohesion);
    }
}
