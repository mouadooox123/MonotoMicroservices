package fr.neonsplit.metrics;

import fr.neonsplit.analysis.AnalysisReport.SourceRange;
import fr.neonsplit.graph.CodeGraph;
import org.jgrapht.alg.connectivity.KosarajuStrongConnectivityInspector;
import org.jgrapht.graph.DefaultDirectedGraph;
import org.jgrapht.graph.DefaultEdge;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;

import static fr.neonsplit.graph.CodeGraph.*;

@Component
public class MetricEngine {
    public record Evidence(String label, String nodeId, SourceRange source) {}
    public record Metric(String id, String name, String description, Double value, List<Evidence> contributors) {}
    public record Unit(String id, int types, int ca, int ce, Double instability, double abstraction, Double distance) {}
    public record Snapshot(List<Metric> metrics, List<Unit> units) {
        public Double value(String id) {
            return metrics.stream().filter(metric -> metric.id().equals(id)).findFirst().orElseThrow().value();
        }
    }
    public record Comparison(Snapshot before, Snapshot after) {}
    public record Link(String source, String target, double weight) {}

    public Map<String, String> original(CodeGraph graph) {
        Map<String, String> result = new TreeMap<>();
        for (Node node : graph.nodes()) if (isType(node)) {
            result.put(node.id(), node.packageName().isEmpty() ? "(package par défaut)" : node.packageName());
        }
        return result;
    }

    public Comparison compare(CodeGraph graph, Map<String, String> assignment) {
        return new Comparison(measure(graph, original(graph), false), measure(graph, assignment, true));
    }

    public Snapshot measure(CodeGraph graph, Map<String, String> assignment, boolean proposed) {
        Map<String, Node> nodes = graph.nodes().stream().filter(CodeGraph::isType)
                .collect(Collectors.toMap(Node::id, node -> node));
        List<Edge> dependencies = dependencies(graph);
        List<Edge> cut = dependencies.stream()
                .filter(edge -> !assignment.get(edge.source()).equals(assignment.get(edge.target()))).toList();
        Map<String, Set<String>> inbound = new TreeMap<>();
        Map<String, Set<String>> outbound = new TreeMap<>();
        Map<String, Set<String>> classDependencies = new TreeMap<>();
        Map<String, List<Node>> groups = new TreeMap<>();
        var unitGraph = new DefaultDirectedGraph<String, DefaultEdge>(DefaultEdge.class);
        nodes.values().forEach(node -> groups.computeIfAbsent(assignment.get(node.id()), ignored -> new ArrayList<>()).add(node));
        groups.keySet().forEach(unitGraph::addVertex);
        for (var edge : dependencies) {
            classDependencies.computeIfAbsent(edge.source(), ignored -> new LinkedHashSet<>()).add(edge.target());
        }
        for (var edge : cut) {
            String from = assignment.get(edge.source());
            String to = assignment.get(edge.target());
            inbound.computeIfAbsent(to, ignored -> new LinkedHashSet<>()).add(edge.source());
            outbound.computeIfAbsent(from, ignored -> new LinkedHashSet<>()).add(edge.target());
            unitGraph.addEdge(from, to);
        }
        List<Unit> units = new ArrayList<>();
        List<Evidence> abstractTypes = new ArrayList<>();
        for (var entry : groups.entrySet()) {
            String id = entry.getKey();
            List<Node> types = entry.getValue();
            int ca = inbound.getOrDefault(id, Set.of()).size();
            int ce = outbound.getOrDefault(id, Set.of()).size();
            double a = types.stream().filter(Node::abstractType).count() / (double) types.size();
            Double i = ca + ce == 0 ? null : (double) ce / (ca + ce);
            units.add(new Unit(id, types.size(), ca, ce, i, a, i == null ? null : Math.abs(a + i - 1)));
            types.stream().filter(Node::abstractType).sorted(Comparator.comparing(Node::id))
                    .map(node -> evidence(node, node.detail())).forEach(abstractTypes::add);
        }
        List<Set<String>> cycles = new KosarajuStrongConnectivityInspector<>(unitGraph).stronglyConnectedSets().stream()
                .filter(component -> component.size() > 1).toList();
        List<Evidence> cycleEvidence = cut.stream().filter(edge -> cycles.stream().anyMatch(component ->
                component.contains(assignment.get(edge.source())) && component.contains(assignment.get(edge.target()))))
                .map(edge -> edgeEvidence(edge, nodes)).distinct().toList();
        Map<String, Set<String>> entityOwners = new TreeMap<>();
        nodes.values().stream().filter(node -> node.kind() == Kind.ENTITY)
                .forEach(node -> entityOwners.put(node.id(), new HashSet<>(Set.of(assignment.get(node.id())))));
        for (var edge : dependencies) {
            if (entityOwners.containsKey(edge.target())) entityOwners.get(edge.target()).add(assignment.get(edge.source()));
        }
        List<Evidence> shared = entityOwners.entrySet().stream().filter(entry -> entry.getValue().size() > 1)
                .map(entry -> evidence(nodes.get(entry.getKey()), nodes.get(entry.getKey()).detail()
                        + " · " + String.join(", ", entry.getValue().stream().sorted().toList()))).toList();
        List<Evidence> cuts = cut.stream().map(edge -> edgeEvidence(edge, nodes)).distinct().toList();
        List<Edge> calls = cut.stream().filter(link -> link.relation() == Relation.CALL).toList();
        List<Evidence> callEvidence = calls.stream().map(edge -> edgeEvidence(edge, nodes)).toList();
        List<Evidence> cbo = classDependencies.entrySet().stream()
                .sorted(Comparator.<Map.Entry<String, Set<String>>>comparingInt(entry -> entry.getValue().size())
                        .reversed().thenComparing(Map.Entry::getKey))
                .map(entry -> evidence(nodes.get(entry.getKey()), nodes.get(entry.getKey()).detail() + " · " + entry.getValue().size()))
                .toList();
        List<Evidence> lcom = graph.lcom().entrySet().stream().filter(entry -> entry.getValue() > 0)
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed().thenComparing(Map.Entry::getKey))
                .map(entry -> evidence(nodes.get(entry.getKey()), nodes.get(entry.getKey()).detail() + " · " + entry.getValue()))
                .toList();
        List<Link> weighted = weighted(graph);
        List<Evidence> within = dependencies.stream()
                .filter(edge -> assignment.get(edge.source()).equals(assignment.get(edge.target())))
                .map(edge -> edgeEvidence(edge, nodes)).distinct().toList();
        List<Evidence> incoming = cut.stream().map(edge -> evidence(nodes.get(edge.source()),
                nodes.get(edge.source()).detail() + " → " + assignment.get(edge.target()))).distinct().toList();
        List<Evidence> outgoing = cut.stream().map(edge -> evidence(nodes.get(edge.target()),
                assignment.get(edge.source()) + " → " + nodes.get(edge.target()).detail())).distinct().toList();
        return new Snapshot(List.of(
                metric("ca", "Ca", "Nombre moyen de types externes qui dépendent d’une unité.", avg(units.stream().map(Unit::ca).toList()), incoming),
                metric("ce", "Ce", "Nombre moyen de types externes dont une unité dépend.", avg(units.stream().map(Unit::ce).toList()), outgoing),
                metric("instability", "Instabilité", "Moyenne de I = Ce / (Ca + Ce). Une unité sans couplage est exclue.", avg(units.stream().map(Unit::instability).toList()), cuts),
                metric("abstraction", "Abstraction", "Moyenne des proportions d’interfaces et de classes abstraites par unité.", avg(units.stream().map(Unit::abstraction).toList()), abstractTypes),
                metric("distance", "Distance", "Moyenne de |A + I − 1|. Une unité sans instabilité mesurable est exclue.", avg(units.stream().map(Unit::distance).toList()), cuts),
                metric("cbo", "CBO", "Nombre moyen de types du projet dont dépend chaque classe. Un déplacement seul ne modifie pas le code.", nodes.isEmpty() ? null :
                        classDependencies.values().stream().mapToInt(Set::size).sum() / (double) nodes.size(), cbo),
                metric("lcom", "LCOM4", "Nombre moyen de groupes de méthodes liées par un appel ou un champ partagé. Les types sans méthode d’instance sont exclus.",
                        avg(graph.lcom().values().stream().filter(value -> value > 0).toList()), lcom),
                metric("modularity", "Modularité", "Part des dépendances pondérées internes corrigée par la part attendue pour cette partition.",
                        modularity(weighted, assignment), within),
                metric("cycles", "Cycles", "Nombre de groupes d’unités qui dépendent les unes des autres par des chemins dirigés.", (double) cycles.size(), cycleEvidence),
                metric("calls", proposed ? "Appels interservices" : "Appels entre packages", "Sites d’appel résolus qui franchissent une frontière. La fréquence à l’exécution reste inconnue.",
                        (double) calls.size(), callEvidence),
                metric("shared", "Entités partagées", "Entités référencées dans plusieurs unités, propriétaire inclus.", (double) shared.size(), shared),
                metric("cuts", "Relations traversantes", "Relations du code qui franchissent une frontière de la partition.", (double) cut.size(), cuts)
        ), units);
    }

    public List<Edge> dependencies(CodeGraph graph) {
        return graph.edges().stream().filter(edge -> edge.relation() != Relation.CONTAINS).toList();
    }

    public List<Link> weighted(CodeGraph graph) {
        record Pair(String first, String second) {}
        Map<Pair, Double> weights = new TreeMap<>(Comparator.comparing(Pair::first).thenComparing(Pair::second));
        for (var edge : dependencies(graph)) {
            var pair = edge.source().compareTo(edge.target()) < 0 ? new Pair(edge.source(), edge.target())
                    : new Pair(edge.target(), edge.source());
            double weight = switch (edge.relation()) {
                case CALL, WRITE, MANAGES -> 3;
                case INHERITS, READ -> 2;
                default -> 1;
            };
            weights.merge(pair, weight, Double::sum);
        }
        return weights.entrySet().stream().map(entry -> new Link(entry.getKey().first(), entry.getKey().second(), entry.getValue())).toList();
    }

    private Double modularity(List<Link> links, Map<String, String> assignment) {
        if (links.isEmpty()) return null;
        double total = links.stream().mapToDouble(Link::weight).sum();
        double internal = 0;
        Map<String, Double> degrees = new TreeMap<>();
        for (Link link : links) {
            String a = assignment.get(link.source());
            String b = assignment.get(link.target());
            degrees.merge(a, link.weight(), Double::sum);
            degrees.merge(b, link.weight(), Double::sum);
            if (a.equals(b)) internal += link.weight();
        }
        double expected = degrees.values().stream().mapToDouble(value -> Math.pow(value / (2 * total), 2)).sum();
        return internal / total - expected;
    }

    private Double avg(List<? extends Number> values) {
        var average = values.stream().filter(java.util.Objects::nonNull).mapToDouble(Number::doubleValue).average();
        return average.isPresent() ? average.getAsDouble() : null;
    }

    private Metric metric(String id, String name, String info, Double value, List<Evidence> evidence) {
        return new Metric(id, name, info, value, evidence);
    }

    private Evidence evidence(Node node, String label) {
        return new Evidence(label, node.id(), node.source());
    }

    private Evidence edgeEvidence(Edge edge, Map<String, Node> nodes) {
        return new Evidence(nodes.get(edge.source()).label() + " → " + nodes.get(edge.target()).label(),
                edge.source(), edge.evidence());
    }
}
