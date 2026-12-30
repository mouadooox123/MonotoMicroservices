package fr.neonsplit.proposals;

import fr.neonsplit.graph.CodeGraph;
import fr.neonsplit.metrics.MetricEngine;
import fr.neonsplit.metrics.MetricEngine.Comparison;
import fr.neonsplit.metrics.MetricEngine.Snapshot;
import nl.cwts.networkanalysis.Clustering;
import nl.cwts.networkanalysis.LeidenAlgorithm;
import nl.cwts.networkanalysis.Network;
import nl.cwts.util.LargeDoubleArray;
import nl.cwts.util.LargeIntArray;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.text.Normalizer;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.stream.Collectors;

import static fr.neonsplit.graph.CodeGraph.*;

@Component
public class ProposalEngine {
    public record Service(String id, String name, List<String> types, int endpoints, int entities) {}
    public record Proposal(String id, String title, String method, List<Service> services, Map<String, String> assignment,
                           Snapshot metrics, Double score, List<String> advantages, List<String> disadvantages,
                           List<String> risks) {}
    public record Options(List<Proposal> proposals, String recommendedId, String justification, String rubric) {}
    public record Stage(String title, String task, List<String> extracted, List<String> switched, String retiring) {}
    public record Scenario(List<Service> services, Map<String, String> assignment, Comparison metrics, List<Stage> stages) {}
    public record Blast(String failed, List<List<String>> waves, List<String> affected) {}

    private static final Set<String> TECHNICAL = Set.of("api", "application", "config", "configuration", "controller",
            "controllers", "domain", "dto", "entity", "entities", "infra", "infrastructure", "model", "persistence",
            "repository", "repositories", "rest", "service", "services", "web", "adapter", "adapters", "impl", "common", "util");
    private static final String RUBRIC = "40 % modularité positive, 35 % relations conservées, 15 % absence de cycles entre services et 10 % entités sans partage. Le score est indicatif.";
    private final MetricEngine metrics;

    public ProposalEngine(MetricEngine metrics) {
        this.metrics = metrics;
    }

    public Options options(CodeGraph original) {
        CodeGraph graph = original.businessGraph();
        var baseline = domains(graph);
        boolean hasEntities = graph.nodes().stream().anyMatch(node -> node.kind() == Kind.ENTITY);
        List<Proposal> proposals = List.of(
                create(graph, "A", "Domaines métier", "Les packages métier guident le découpage. À défaut, les familles de noms récurrentes servent d’indices.", baseline),
                create(graph, "B", "Propriété des données", hasEntities
                        ? "Entités, tables déclarées, repositories et proximité des types."
                        : "Aucune entité JPA détectée : les sources ne permettent pas de déduire la propriété des données.", dataOwnership(graph, baseline)),
                create(graph, "C", "Communautés Leiden", "Leiden regroupe les types fortement liés. Les noms résument les packages ou entités du groupe.", leiden(graph, baseline))
        );
        var best = proposals.stream().filter(proposal -> proposal.score() != null)
                .max(Comparator.comparingDouble(Proposal::score).thenComparing(Proposal::id, Comparator.reverseOrder()));
        String justification = best.map(proposal -> explain(graph, proposal, proposals))
                .orElse("Les sources ne documentent pas assez de relations et de frontières distinctes pour recommander un découpage.");
        if (graph != original) justification += " Les lanceurs Spring Boot sans logique métier restent visibles dans le rayon X et sont remplacés à l’export.";
        return new Options(proposals, best.map(Proposal::id).orElse(null), justification, RUBRIC);
    }

    private String explain(CodeGraph graph, Proposal best, List<Proposal> proposals) {
        StringBuilder result = new StringBuilder("La proposition " + best.id() + " obtient "
                + String.format(Locale.FRANCE, "%.1f", best.score()) + "/100 pour " + best.services().size() + " services candidats. ");
        List<Proposal> ranked = proposals.stream().filter(p -> p.score() != null).toList();
        if (ranked.size() == 1) result.append("C’est la seule partition évaluable. ");
        if (ranked.stream().filter(p -> best.score().equals(p.score())).count() > 1)
            result.append("Les meilleurs scores sont à égalité. L’ordre A, B, C départage les candidats. ");
        Map<List<List<String>>, List<String>> identical = new LinkedHashMap<>();
        for (var p : ranked) {
            var partition = p.services().stream().map(Service::types).sorted(Comparator.comparing(List::getFirst)).toList();
            identical.computeIfAbsent(partition, ignored -> new ArrayList<>()).add(p.id());
        }
        identical.values().stream().filter(ids -> ids.size() > 1).forEach(ids ->
                result.append(String.join(" et ", ids)).append(" regroupent exactement les mêmes types. "));
        var next = ranked.stream().filter(p -> !p.id().equals(best.id()) && !samePartition(p, best))
                .max(Comparator.comparingDouble(Proposal::score));
        next.ifPresent(other -> {
            var differences = new ArrayList<String>();
            for (String id : List.of("shared", "calls", "cycles", "cuts", "modularity")) {
                var metric = best.metrics().metrics().stream().filter(m -> m.id().equals(id)).findFirst().orElseThrow();
                double a = metric.value(), b = other.metrics().value(id);
                if (Math.abs(a - b) < 0.0005) continue;
                String format = id.equals("modularity") ? "%.3f contre %.3f" : "%.0f contre %.0f";
                differences.add(metric.name().toLowerCase(Locale.FRANCE) + " (" + String.format(Locale.FRANCE, format, a, b) + ")");
            }
            if (!differences.isEmpty()) result.append("Comparaison avec ").append(other.id()).append(" · ")
                    .append(String.join(", ", differences)).append(". ");
            var byId = graph.nodes().stream().collect(Collectors.toMap(Node::id, Function.identity()));
            var previouslyShared = sharedTypes(other);
            previouslyShared.removeAll(sharedTypes(best));
            graph.edges().stream().filter(e -> e.relation() != Relation.CONTAINS && previouslyShared.contains(e.target()))
                    .filter(e -> !other.assignment().get(e.source()).equals(other.assignment().get(e.target())))
                    .findFirst().ifPresent(e -> result.append(byId.get(e.source()).label()).append(" et ")
                            .append(byId.get(e.target()).label()).append(" sont réunis dans le même service. "));
            if (best.metrics().value("calls").equals(other.metrics().value("calls")) && best.metrics().value("calls") > 0)
                result.append("Les deux scénarios conservent ").append(best.metrics().value("calls").intValue())
                        .append(" site(s) d’appel entre services. ");
        });
        if (best.metrics().value("cycles") > 0) result.append("Un couplage cyclique subsiste. Traitez-le avant de séparer les déploiements.");
        else if (best.metrics().value("shared") > 0) result.append("Attribuez un propriétaire unique aux entités partagées avant la bascule.");
        else result.append("Confirmez ces frontières avec les responsables métier et vérifiez les transactions.");
        return result.toString();
    }

    private Set<String> sharedTypes(Proposal proposal) {
        return proposal.metrics().metrics().stream().filter(m -> m.id().equals("shared"))
                .flatMap(m -> m.contributors().stream()).map(MetricEngine.Evidence::nodeId).collect(Collectors.toSet());
    }

    private boolean samePartition(Proposal a, Proposal b) {
        return a.services().size() == b.services().size() && a.services().stream().map(Service::types).collect(Collectors.toSet())
                .equals(b.services().stream().map(Service::types).collect(Collectors.toSet()));
    }

    public Scenario scenario(CodeGraph graph, String strategy, Map<String, String> moves) {
        return scenario(graph, options(graph), strategy, moves);
    }

    public Scenario scenario(CodeGraph original, Options options, String strategy, Map<String, String> moves) {
        CodeGraph graph = original.businessGraph();
        Proposal selected = options.proposals().stream().filter(proposal -> proposal.id().equals(strategy)).findFirst()
                .orElseThrow(() -> badRequest("Proposition inconnue."));
        Map<String, String> assignment = new TreeMap<>(selected.assignment());
        Map<String, String> names = selected.services().stream().collect(Collectors.toMap(Service::id, Service::name));
        Map<String, String> files = new HashMap<>();
        for (var node : classes(graph)) files.put(node.id(), node.source().file());
        Map<String, String> targets = new HashMap<>();
        if (moves != null) {
            for (var move : moves.entrySet()) {
                if (!files.containsKey(move.getKey()) || !names.containsKey(move.getValue())) {
                    throw badRequest("Type ou service inconnu dans la simulation.");
                }
                String file = files.get(move.getKey());
                String previous = targets.putIfAbsent(file, move.getValue());
                if (previous != null && !previous.equals(move.getValue())) {
                    throw badRequest("Les types du même fichier doivent rester dans le même projet.");
                }
            }
        }
        files.forEach((id, file) -> {
            if (targets.containsKey(file)) assignment.put(id, targets.get(file));
        });
        List<Service> services = services(graph, assignment, names);
        return new Scenario(services, assignment, metrics.compare(graph, assignment), stages(graph, services, assignment));
    }

    public Blast blast(CodeGraph graph, Scenario scenario, String failed) {
        if (scenario.services().stream().noneMatch(service -> service.id().equals(failed))) {
            throw badRequest("Service inconnu.");
        }
        Map<String, Set<String>> callers = new HashMap<>();
        for (var edge : graph.edges()) {
            if (edge.relation() != Relation.CALL) continue;
            String from = scenario.assignment().get(edge.source());
            String to = scenario.assignment().get(edge.target());
            if (from != null && to != null && !from.equals(to)) callers.computeIfAbsent(to, ignored -> new TreeSet<>()).add(from);
        }
        List<List<String>> waves = new ArrayList<>();
        List<String> frontier = List.of(failed);
        Set<String> seen = new LinkedHashSet<>(frontier);
        while (!frontier.isEmpty()) {
            waves.add(frontier);
            Set<String> next = new TreeSet<>();
            for (String service : frontier) {
                for (String caller : callers.getOrDefault(service, Set.of())) {
                    if (seen.add(caller)) next.add(caller);
                }
            }
            frontier = List.copyOf(next);
        }
        return new Blast(failed, waves, seen.stream().filter(service -> !service.equals(failed)).toList());
    }

    private Proposal create(CodeGraph graph, String id, String title, String method, Map<String, String> labels) {
        Map<String, String> assignment = new TreeMap<>();
        Map<String, String> keys = new LinkedHashMap<>();
        Map<String, String> names = new LinkedHashMap<>();
        Map<String, String> fileGroup = new HashMap<>();
        for (var node : classes(graph)) {
            String label = fileGroup.computeIfAbsent(node.source().file(), ignored -> labels.get(node.id()));
            String service = keys.computeIfAbsent(label, ignored -> "svc-" + (keys.size() + 1) + "-" + slug(label));
            names.put(service, label);
            assignment.put(node.id(), service);
        }
        Snapshot snapshot = metrics.measure(graph, assignment, true);
        List<Service> services = services(graph, assignment, names);
        boolean missingData = id.equals("B") && graph.nodes().stream().noneMatch(node -> node.kind() == Kind.ENTITY);
        var score = missingData ? null : score(graph, snapshot, services.size());
        List<String> advantages = List.of(switch (id) {
            case "A" -> "Suit les noms et regroupements métier présents dans l’arborescence.";
            case "B" -> missingData ? "Aucune entité JPA détectée dans les sources analysées."
                    : "Rend visibles les propriétaires de données et les accès croisés.";
            default -> "Exploite la proximité mesurée des dépendances dans le code.";
        }, snapshot.value("cycles").intValue() == 0 ? "Aucun cycle entre unités dans le graphe observé."
                : "Les cycles entre unités sont localisés dans le tableau de métriques.");
        List<String> disadvantages = List.of(switch (id) {
            case "A" -> "Des dossiers techniques ou des noms génériques peuvent masquer les frontières métier.";
            case "B" -> missingData ? "Fournir les entités et repositories pour construire une proposition fondée sur les données."
                    : "Le modèle JPA peut regrouper des responsabilités qui devraient évoluer séparément.";
            default -> "Une communauté structurelle ne correspond pas forcément à une responsabilité métier.";
        });
        List<String> risks = List.of(
                snapshot.value("shared").intValue() + " entité(s) référencée(s) dans plusieurs unités.",
                snapshot.value("calls").intValue() + " site(s) d’appel à examiner pour les adapter à une frontière réseau.",
                "Valider les transactions, les accès dynamiques et les contrats au moment de l’extraction.");
        return new Proposal(id, title, method, services, assignment, snapshot, score, advantages, disadvantages, risks);
    }

    private Double score(CodeGraph graph, Snapshot snapshot, int units) {
        int total = metrics.dependencies(graph).size();
        if (units < 2 || total == 0 || snapshot.value("modularity") == null) return null;
        long entities = graph.nodes().stream().filter(node -> node.kind() == Kind.ENTITY).count();
        double quality = Math.max(0, snapshot.value("modularity"));
        double internal = 1 - snapshot.value("cuts") / total;
        double cycles = snapshot.value("cycles") == 0 ? 1 : 0;
        double ownership = entities == 0 ? 1 : 1 - snapshot.value("shared") / entities;
        return Math.round(1000 * (0.40 * quality + 0.35 * internal + 0.15 * cycles + 0.10 * ownership)) / 10.0;
    }

    private List<Service> services(CodeGraph graph, Map<String, String> assignment, Map<String, String> names) {
        Map<String, List<String>> groups = new TreeMap<>();
        Map<String, Integer> endpoints = new HashMap<>();
        Map<String, Integer> entities = new HashMap<>();
        for (Node node : graph.nodes()) {
            if (isType(node)) {
                String group = assignment.get(node.id());
                groups.computeIfAbsent(group, ignored -> new ArrayList<>()).add(node.id());
                if (node.kind() == Kind.ENTITY) entities.merge(group, 1, Integer::sum);
            } else if (node.kind() == Kind.ENDPOINT) {
                endpoints.merge(assignment.get(node.parentId()), 1, Integer::sum);
            }
        }
        return groups.entrySet().stream().map(entry -> new Service(entry.getKey(), names.get(entry.getKey()),
                entry.getValue().stream().sorted().toList(), endpoints.getOrDefault(entry.getKey(), 0),
                entities.getOrDefault(entry.getKey(), 0))).toList();
    }

    private List<Node> classes(CodeGraph graph) {
        return graph.nodes().stream().filter(CodeGraph::isType).sorted(Comparator.comparing(Node::id)).toList();
    }

    private Map<String, String> domains(CodeGraph graph) {
        List<Node> nodes = classes(graph);
        List<String[]> packages = nodes.stream().map(Node::packageName).filter(value -> !value.isEmpty())
                .distinct().map(value -> value.split("\\.")).toList();
        int common = 0;
        if (packages.size() > 1) {
            String[] first = packages.getFirst();
            while (common < first.length) {
                int position = common;
                if (packages.stream().anyMatch(parts -> parts.length <= position || !parts[position].equals(first[position]))) break;
                common++;
            }
        }
        Map<String, String> labels = new TreeMap<>();
        for (var node : nodes) {
            String[] parts = node.packageName().split("\\.");
            String label = "Socle";
            if (packages.size() == 1 && !parts[0].isEmpty() && !TECHNICAL.contains(parts[parts.length - 1]))
                label = human(parts[parts.length - 1]);
            for (int index = common; packages.size() > 1 && index < parts.length; index++) {
                if (!parts[index].isBlank() && !TECHNICAL.contains(parts[index])) {
                    label = human(parts[index]);
                    break;
                }
            }
            labels.put(node.id(), label);
        }
        if (new HashSet<>(labels.values()).size() == 1) {
            Map<String, Long> families = nodes.stream().collect(Collectors.groupingBy(this::stem, TreeMap::new, Collectors.counting()));
            if (families.values().stream().filter(count -> count >= 2).count() >= 2) {
                for (Node node : nodes) labels.put(node.id(), families.get(stem(node)) >= 2 ? stem(node) : "Socle");
            }
        }
        return labels;
    }

    private String stem(Node node) {
        String stem = node.label().replaceFirst("(?:RestController|Controller|Repository|Service|Entity|Dto|DTO|Mapper|Facade|Resource|Dao|DAO)(?:Impl)?$", "");
        return human(stem.isEmpty() ? node.label() : stem);
    }

    private Map<String, String> dataOwnership(CodeGraph graph, Map<String, String> fallback) {
        Map<String, String> labels = new TreeMap<>();
        Map<String, String> tables = new TreeMap<>();
        for (Node node : classes(graph)) if (node.kind() == Kind.ENTITY) {
            labels.put(node.id(), node.table() == null ? "Données " + node.label()
                    : tables.computeIfAbsent(node.table(), ignored -> "Données " + node.table()));
        }
        if (labels.isEmpty()) return fallback;
        List<Edge> links = metrics.dependencies(graph);
        for (var edge : links) {
            if (edge.relation() == Relation.MANAGES && labels.containsKey(edge.target())) {
                labels.putIfAbsent(edge.source(), labels.get(edge.target()));
            }
        }
        Map<String, Map<String, Double>> neighbors = new TreeMap<>();
        for (var link : metrics.weighted(graph)) {
            neighbors.computeIfAbsent(link.source(), ignored -> new TreeMap<>()).put(link.target(), link.weight());
            neighbors.computeIfAbsent(link.target(), ignored -> new TreeMap<>()).put(link.source(), link.weight());
        }
        while (true) {
            Map<String, String> additions = new TreeMap<>();
            for (String id : fallback.keySet()) if (!labels.containsKey(id)) {
                Map<String, Double> votes = new TreeMap<>();
                neighbors.getOrDefault(id, Map.of()).forEach((neighbor, weight) -> {
                    if (labels.containsKey(neighbor)) votes.merge(labels.get(neighbor), weight, Double::sum);
                });
                votes.entrySet().stream().max(Map.Entry.<String, Double>comparingByValue()
                        .thenComparing(Map.Entry::getKey, Comparator.reverseOrder()))
                        .ifPresent(vote -> additions.put(id, vote.getKey()));
            }
            if (additions.isEmpty()) break;
            labels.putAll(additions);
        }
        fallback.forEach(labels::putIfAbsent);
        return labels;
    }

    private Map<String, String> leiden(CodeGraph graph, Map<String, String> fallback) {
        var weights = metrics.weighted(graph);
        if (weights.isEmpty()) return fallback;
        List<Node> types = classes(graph);
        Map<String, Integer> indices = new HashMap<>();
        List<Map<Integer, Double>> adjacent = new ArrayList<>();
        for (int index = 0; index < types.size(); index++) {
            indices.put(types.get(index).id(), index);
            adjacent.add(new TreeMap<>());
        }
        for (var link : weights) {
            int a = indices.get(link.source());
            int b = indices.get(link.target());
            adjacent.get(a).put(b, link.weight());
            adjacent.get(b).put(a, link.weight());
        }
        long[] offsets = new long[types.size() + 1];
        LargeIntArray neighbors = new LargeIntArray(2L * weights.size());
        LargeDoubleArray links = new LargeDoubleArray(2L * weights.size());
        long position = 0;
        for (int index = 0; index < adjacent.size(); index++) {
            offsets[index] = position;
            for (var edge : adjacent.get(index).entrySet()) {
                neighbors.set(position, edge.getKey());
                links.set(position++, edge.getValue());
            }
        }
        offsets[types.size()] = position;
        Network network = new Network(types.size(), true, offsets, neighbors, links, true);
        Clustering clustering = new Clustering(types.size());
        var algorithm = new LeidenAlgorithm(1 / (2 * network.getTotalEdgeWeight()), 12, 0.01, new Random(42));
        algorithm.improveClustering(network, clustering);
        Map<Integer, List<Node>> communities = new LinkedHashMap<>();
        for (int i = 0; i < types.size(); i++)
            communities.computeIfAbsent(clustering.getCluster(i), ignored -> new ArrayList<>()).add(types.get(i));
        Map<String, String> labels = new TreeMap<>();
        Set<String> used = new HashSet<>();
        for (var members : communities.values()) {
            Map<String, Long> domains = members.stream().map(n -> fallback.get(n.id())).filter(s -> !s.equals("Socle"))
                    .collect(Collectors.groupingBy(Function.identity(), TreeMap::new, Collectors.counting()));
            String base = domains.entrySet().stream().filter(entry -> entry.getValue() * 2 > members.size())
                    .map(Map.Entry::getKey).findFirst().orElseGet(() -> members.stream().filter(n -> n.kind() == Kind.ENTITY)
                            .map(Node::label).findFirst().orElseGet(() -> stem(members.getFirst())));
            String name = base;
            for (int suffix = 2; !used.add(name); suffix++) name = base + " · " + suffix;
            for (Node member : members) labels.put(member.id(), name);
        }
        return labels;
    }

    private List<Stage> stages(CodeGraph graph, List<Service> services, Map<String, String> assignment) {
        List<Stage> stages = new ArrayList<>();
        List<String> extracted = new ArrayList<>();
        List<String> switched = new ArrayList<>();
        stages.add(new Stage("Observer le monolithe", "Mesurer les routes, les appels et les transactions qui devront être préservés.", List.of(), List.of(), null));
        if (services.isEmpty()) return stages;
        stages.add(new Stage("Poser la passerelle", "Faire transiter le trafic par la passerelle et garder les routes servies par le monolithe.", List.of(), List.of(), null));
        Map<String, Set<String>> outgoing = new HashMap<>();
        for (var edge : metrics.dependencies(graph)) {
            String from = assignment.get(edge.source());
            String to = assignment.get(edge.target());
            if (!from.equals(to)) outgoing.computeIfAbsent(from, ignored -> new TreeSet<>()).add(to);
        }
        Set<String> remaining = services.stream().map(Service::id).collect(Collectors.toCollection(TreeSet::new));
        Map<String, Service> catalog = services.stream().collect(Collectors.toMap(Service::id, Function.identity()));
        while (!remaining.isEmpty()) {
            String next = remaining.stream().min(Comparator.comparingLong((String id) ->
                    outgoing.getOrDefault(id, Set.of()).stream().filter(remaining::contains).count()).thenComparing(Function.identity())).orElseThrow();
            remaining.remove(next);
            Service service = catalog.get(next);
            extracted.add(next);
            stages.add(new Stage("Extraire " + service.name(), "Préparer les contrats, adapter les dépendances et valider les données à migrer.",
                    List.copyOf(extracted), List.copyOf(switched), null));
            switched.add(next);
            stages.add(new Stage("Basculer " + service.name(), "Dévier une partie du trafic après validation. Prévoir le retour vers le monolithe.",
                    List.copyOf(extracted), List.copyOf(switched), null));
        }
        stages.add(new Stage("Préparer le retrait", "Retirer le monolithe après validation des données, du trafic et du plan de retour.",
                List.copyOf(extracted), List.copyOf(switched), "monolithe"));
        return stages;
    }

    private String human(String value) {
        return value.isEmpty() ? "Socle" : value.substring(0, 1).toUpperCase(Locale.ROOT) + value.substring(1);
    }

    private String slug(String value) {
        String ascii = Normalizer.normalize(value, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
        return ascii.isEmpty() ? "service" : ascii.substring(0, Math.min(35, ascii.length()));
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
