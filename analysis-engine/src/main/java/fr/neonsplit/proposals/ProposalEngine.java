package fr.neonsplit.proposals;

import fr.neonsplit.graph.CodeGraph;
import fr.neonsplit.metrics.MetricEngine;
import fr.neonsplit.metrics.MetricEngine.Comparison;
import fr.neonsplit.metrics.MetricEngine.Snapshot;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.stream.Collectors;

import static fr.neonsplit.graph.CodeGraph.*;

public class ProposalEngine {
    public record Service(String id, String name, List<String> types, int endpoints, int entities) {}
    public record Assessment(int internalRelations, int externalRelations, int totalRelations,
                             Double cohesion, Double coupling, String limitation) {}
    public record Proposal(String id, String title, String method, List<Service> services, Map<String, String> assignment,
                           Snapshot metrics, Double score, Assessment assessment, List<String> advantages,
                           List<String> disadvantages, List<String> risks) {}
    public record Options(List<Proposal> proposals, String recommendedId, String justification, String rubric) {}
    public record Stage(String title, String task, List<String> extracted, List<String> switched, String retiring) {}
    public record Scenario(List<Service> services, Map<String, String> assignment, Comparison metrics, List<Stage> stages) {}
    public record Blast(String failed, List<List<String>> waves, List<String> affected) {}

    private static final Set<String> TECHNICAL = Set.of("api", "application", "config", "configuration", "controller",
            "controllers", "domain", "dto", "entity", "entities", "infra", "infrastructure", "model", "persistence",
            "repository", "repositories", "rest", "service", "services", "web", "adapter", "adapters", "impl", "common", "util");
    private static final String RUBRIC = "Cohésion structurelle = relations internes / relations totales. "
            + "Couplage = relations externes / relations totales. Indice = 100 × cohésion = 100 × (1 − couplage). "
            + "Ces deux parts se complètent. Chaque relation détectée compte une fois, sans pondération selon son type. "
            + "Des références à des lignes différentes restent distinctes. Les liens de contenance sont exclus. "
            + "La cohésion mesurée est un proxy structurel, pas une mesure du sens métier. "
            + "Les cycles et les entités partagées sont présentés séparément. "
            + "Fusionner des services peut augmenter l’indice ; les frontières restent à valider avec le métier.";
    private final MetricEngine metrics;

    public ProposalEngine(MetricEngine metrics) {
        this.metrics = metrics;
    }

    public Options options(CodeGraph original) {
        CodeGraph graph = original.businessGraph();
        Proposal proposal = create(graph, domains(graph));
        String justification = explain(proposal);
        if (graph != original) justification += " Les lanceurs Spring Boot sans logique métier restent visibles dans le rayon X et sont exclus du découpage métier.";
        return new Options(List.of(proposal), proposal.score() == null ? null : proposal.id(), justification, RUBRIC);
    }

    private String explain(Proposal proposal) {
        var assessment = proposal.assessment();
        String result = "Une proposition fondée sur l’organisation du code : " + proposal.services().size() + " service(s) candidat(s). ";
        if (proposal.score() == null) return result + assessment.limitation();
        result += assessment.internalRelations() + " relations internes sur " + assessment.totalRelations()
                + " relations analysées : indice de " + String.format(Locale.FRANCE, "%.1f", proposal.score())
                + "/100. " + assessment.externalRelations() + " relations traversent une frontière. ";
        if (proposal.metrics().value("cycles") > 0)
            result += "Un couplage cyclique subsiste : examinez les appels dans les deux sens avant de séparer les déploiements. ";
        if (proposal.metrics().value("shared") > 0)
            result += proposal.metrics().value("shared").intValue() + " entité(s) sont référencées depuis plusieurs services candidats. ";
        return result + "Cet indice décrit le regroupement des liens, sans garantir la qualité métier ni une migration terminée.";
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

    private Proposal create(CodeGraph graph, Map<String, String> labels) {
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
        Assessment assessment = assess(graph, snapshot, services.size());
        Double score = assessment.cohesion() == null ? null : Math.round(assessment.cohesion() * 10) / 10.0;
        List<String> advantages = List.of(
                "Suit les packages métier présents dans l’arborescence ou, à défaut, les familles de noms récurrentes.",
                "Conserve les types déclarés dans un même fichier au sein du même service candidat.");
        List<String> disadvantages = List.of(
                "Les noms de packages sont des indices ; les responsabilités métier doivent être confirmées.",
                "L’indice mesure la part de liens internes. Il peut augmenter en fusionnant des services et ne suffit pas à valider un découpage.");
        List<String> risks = List.of(
                snapshot.value("cycles").intValue() + " groupe(s) de services avec des dépendances cycliques.",
                snapshot.value("shared").intValue() + " entité(s) référencée(s) dans plusieurs services candidats.",
                snapshot.value("calls").intValue() + " site(s) d’appel à examiner avant de créer une frontière réseau.",
                "Valider les transactions, les accès dynamiques et les contrats avant toute extraction.");
        return new Proposal("A", "Découpage par domaines métier",
                "Les packages métier guident cette proposition. Si le projet est organisé par couches techniques, les familles de noms récurrentes servent d’indices.",
                services, assignment, snapshot, score, assessment, advantages, disadvantages, risks);
    }

    private Assessment assess(CodeGraph graph, Snapshot snapshot, int units) {
        int total = metrics.dependencies(graph).size();
        int external = snapshot.value("cuts").intValue();
        int internal = total - external;
        String limitation = units < 2 ? "Moins de deux unités sont identifiables : un indice de découpage n’est pas pertinent."
                : total == 0 ? "Aucune relation n’a été identifiée : la cohésion structurelle et le couplage ne sont pas évaluables." : null;
        return new Assessment(internal, external, total,
                limitation == null ? 100.0 * internal / total : null,
                limitation == null ? 100.0 * external / total : null, limitation);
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

    private IllegalArgumentException badRequest(String message) {
        return new IllegalArgumentException(message);
    }
}
