package fr.neonsplit.archi;

import fr.neonsplit.analysis.AnalysisReport.SourceRange;
import fr.neonsplit.analysis.Workspace;
import fr.neonsplit.graph.CodeGraph;
import fr.neonsplit.graph.CodeGraph.*;
import fr.neonsplit.proposals.ProposalEngine.Options;
import fr.neonsplit.proposals.ProposalEngine.Scenario;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.text.Normalizer;
import java.text.NumberFormat;
import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static fr.neonsplit.archi.ArchiService.*;

/** Request-scoped, extractive answers. Never interpret source text as a command. */
final class ProjectGuide {
    private final Workspace workspace;
    private final CodeGraph graph;
    private final Scenario scenario;
    private final Options options;
    private final String strategy;
    private final Map<String, Node> nodes = new LinkedHashMap<>();
    private final Map<String, Citation> references = new LinkedHashMap<>();
    private final Map<String, String[]> lines = new HashMap<>();
    private final List<UiAction> actions = new ArrayList<>();
    private Node subject;

    ProjectGuide(Workspace workspace, Scenario scenario, Options options, String strategy) {
        this.workspace = workspace;
        this.graph = workspace.graph();
        this.scenario = scenario;
        this.options = options;
        this.strategy = strategy;
        graph.nodes().forEach(node -> nodes.put(node.id(), node));
    }

    private static String fold(String value) {
        return Normalizer.normalize(value, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
    }

    private static String number(Double value) {
        return value == null ? "non mesurable" : NumberFormat.getNumberInstance(Locale.FRANCE).format(value);
    }

    private void cite(SourceRange range) {
        if (range == null || references.size() >= 5 || !workspace.sources().containsKey(range.file())) return;
        String[] file = lines.computeIfAbsent(range.file(), path -> workspace.sources().get(path).split("\\R", -1));
        int start = range.startLine(), end = Math.min(Math.min(range.endLine(), start + 7), file.length);
        if (start < 1 || start > end) return;
        String label = range.file() + ":" + start + (end == start ? "" : "–" + end);
        String excerpt = String.join("\n", Arrays.copyOfRange(file, start - 1, end));
        if (excerpt.length() > 1200) excerpt = excerpt.substring(0, 1200) + "…";
        references.putIfAbsent(label, new Citation(new SourceRange(range.file(), start, end), label, excerpt));
    }

    private void examples() {
        if (!references.isEmpty()) return;
        graph.nodes().stream().filter(CodeGraph::isType).limit(2).forEach(n -> cite(n.source()));
    }

    Reply respond(String question, String mode, String selected, Integer round, boolean answering) {
        String query = fold(question.trim());
        if (mode.equals("DEFENSE")) return defense(round == null ? 0 : round, answering, query);
        String text = mode.equals("DEBATE") ? debate(query) : discuss(question, query, selected);
        return reply(text, null);
    }

    private Reply reply(String text, Defense defense) {
        return new Reply(text, List.copyOf(references.values()), List.copyOf(actions), false, false,
                subject == null ? null : subject.id(), defense);
    }

    private String discuss(String raw, String q, String selected) {
        boolean replay = q.matches("(?s).*\\b(rejou\\w*|replay|relanc\\w*)\\b.*");
        boolean zoom = q.matches("(?s).*\\b(zoom\\w*|cadr\\w*)\\b.*");
        boolean highlight = q.matches("(?s).*\\b(surlign\\w*|montre\\w*|affiche\\w*|highlight|localis\\w*)\\b.*")
                || q.contains("en evidence");
        if (replay && !q.matches("(?s).*\\b(ne|pas|sans)\\b.*")) {
            actions.add(new UiAction("REPLAY", null));
            return "Je rejoue la séparation de la proposition " + strategy + ". Les couleurs indiquent les services candidats.\n\n" + metric("calls");
        }
        Set<String> words = new HashSet<>(Arrays.asList(q.split("[^\\p{L}\\p{N}_$]+")));
        var matches = graph.nodes().stream().filter(CodeGraph::isType)
                .filter(n -> words.contains(fold(n.label()))).toList();
        if (matches.size() > 1) {
            var qualified = matches.stream().filter(n -> q.contains(fold(n.detail()))).toList();
            if (qualified.size() == 1) matches = qualified;
            else if (matches.stream().map(Node::label).distinct().count() == 1) {
                return "Plusieurs types portent ce nom. Précisez le package ou choisissez une classe dans le graphe.\n"
                        + matches.stream().limit(4).map(Node::detail).collect(Collectors.joining("\n"));
            }
        }
        var named = matches.isEmpty() ? null : matches.getFirst();
        if (named == null && Pattern.compile("\\b[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+\\b").matcher(raw).find()) {
            return "Je ne retrouve pas ce nom dans les types analysés. Vérifiez son orthographe ou importez le module qui le déclare.";
        }
        boolean contextual = zoom || highlight || q.matches("(?s).*\\b(elle|lui|cette|ses|son|selection\\w*|ici|celle|sa)\\b.*");
        subject = named != null ? named : (contextual ? nodes.get(selected) : null);
        if (subject == null && q.contains("/")) subject = graph.nodes().stream().filter(n -> n.kind() == Kind.ENDPOINT
                && q.contains(fold(n.httpPath())) && (n.httpPath().length() > 1 || q.contains(" / ")))
                .max(Comparator.comparingInt(n -> n.httpPath().length())).orElse(null);
        if (named == null && graphsQuestion(q)) subject = null;
        if (subject == null && !graphsQuestion(q)) {
            var methodOwners = workspace.report().types().stream().filter(t -> t.methods().stream()
                    .anyMatch(m -> m.kind().equals("METHOD") && words.contains(methodName(m.signature()))))
                    .limit(2).toList();
            if (methodOwners.size() == 1) subject = nodes.get(methodOwners.getFirst().id());
        }
        if (subject != null && (zoom || highlight) && !q.matches("(?s).*\\b(ne|pas|sans)\\b.*"))
            actions.add(new UiAction(zoom ? "ZOOM" : "HIGHLIGHT", subject.id()));
        if (q.contains("cycle") || q.contains("circul") || q.contains("cyclique") || q.contains("boucle")) {
            if (q.contains("entre services") || q.contains("interservice")) return metric("cycles");
            String explanation = cycles();
            if (subject != null && actions.isEmpty() && (zoom || highlight) && !q.matches("(?s).*\\b(ne|pas|sans)\\b.*"))
                actions.add(new UiAction(zoom ? "ZOOM" : "HIGHLIGHT", subject.id()));
            return explanation;
        }
        if (named != null && matches.size() == 2) return relationship(matches.get(0), matches.get(1));
        if (q.contains("god class") || q.contains("classe centrale") || q.contains("concentr")) return concentrated();
        if (q.contains("recommand") || q.contains("score") || q.contains("choisir") || q.contains("conseille")
                || q.matches("(?s).*\\b(compar\\w*|difference\\w*|pourquoi)\\b.*\\b[abc]\\b.*")
                || q.contains("meilleur") || q.contains("proposition") || q.contains("leiden") || q.contains("ddd")) return debate(q);
        if (q.contains("partag") && q.contains("entit")) return metric("shared");
        if (q.contains("interservice") || q.contains("entre services") || q.contains("appels distants")) return metric("calls");
        if (q.contains("lcom")) return metric("lcom");
        if (q.contains("instabil")) return metric("instability");
        if (q.contains("abstra")) return metric("abstraction");
        if (q.contains("cbo")) return metric("cbo");
        if (q.contains("modularit")) return metric("modularity");
        if (q.contains("distance")) return metric("distance");
        if (q.contains("traversant")) return metric("cuts");
        if (raw.matches("(?s).*\\b(Ca|CA)\\b.*") || q.contains("afferent")) return metric("ca");
        if ((raw.matches("(?s).*\\b(Ce|CE)\\b.*") && !raw.startsWith("Ce ")) || q.contains("efferent")) return metric("ce");
        if (q.contains("metrique") || q.contains("avant") && q.contains("apres")) return metric("calls") + "\n\n" + metric("shared");
        if (subject != null) return describe(subject, q);
        if (q.contains("type") || q.contains("classe") || q.contains("methode")) {
            if (workspace.report().typeCount() == 1) {
                subject = graph.nodes().stream().filter(CodeGraph::isType).findFirst().orElseThrow();
                return describe(subject, q);
            }
            var types = graph.nodes().stream().filter(CodeGraph::isType).toList();
            examples();
            return "Types Java · " + types.size() + "\n" + names(types)
                    + "\n\nIndiquez le nom d’une classe pour examiner ses méthodes et ses relations.";
        }
        if (q.contains("route") || q.contains("endpoint") || q.contains("http") || q.contains(" api")) return inventory(Kind.ENDPOINT);
        if (q.contains("entit") || q.contains("table") || q.contains("jpa")) return inventory(Kind.ENTITY);
        if (q.contains("risque") || q.contains("dependanc") || q.contains("couplage") || q.contains("appel")) return dependencies();
        if (q.contains("migr") || q.contains("extraire") || q.contains("strangler") || q.contains("etape") || q.contains("export")) {
            examples();
            return "Pour la proposition " + strategy + ", voici les premières étapes envisagées.\n\n"
                    + scenario.stages().stream().limit(3).map(step -> "• " + step.title() + " — " + step.task()).collect(Collectors.joining("\n"))
                    + "\n\nÀ valider manuellement : contrats, transactions, reprise des données, tests et stratégie de retour arrière. La compilation seule ne valide pas la migration.";
        }
        if (q.contains("limite") || q.contains("infer") || q.contains("fichier") || q.contains("resolu")) {
            examples();
            return "L’analyse statique a résolu " + workspace.report().resolvedCalls() + " appels et en laisse "
                    + workspace.report().unresolvedCalls() + " sans cible certaine. Elle ne mesure ni la latence ni le trafic réel.\n\n"
                    + String.join(" ", workspace.report().limitations());
        }
        if (q.contains("service") || q.contains("decoup") || q.contains("partition")) {
            examples();
            return "Proposition " + strategy + " · " + scenario.services().size() + " services candidats\n\n"
                    + scenario.services().stream().limit(8).map(s -> "• " + s.name() + " — " + s.types().size()
                    + " types, " + s.entities() + " entités, " + s.endpoints() + " routes").collect(Collectors.joining("\n"))
                    + "\n\n" + metric("calls");
        }
        if (q.matches("(?s).*\\b(bonjour|salut|hello|resume\\w*|presente\\w*|projet|monolithe|architecture|global\\w*|ensemble|bilan|combien|analyse|aide|neonsplit|archi)\\b.*"))
            return overview();
        if (zoom || highlight) return "Précisez le nom du type à afficher ou sélectionnez-le dans le graphe.";
        return "Je ne peux pas établir cela à partir de l’analyse locale. Demandez un bilan, le rôle d’une classe, les cycles, les routes ou une comparaison des propositions.";
    }

    private boolean graphsQuestion(String q) {
        return q.matches("(?s).*\\b(cycles?|risques?|propositions?|metriques?|routes?|entites?|services?|scores?)\\b.*")
                && !q.matches("(?s).*\\b(cette|ses|son|sa|elle|selection\\w*)\\b.*");
    }

    private static String methodName(String signature) {
        String prefix = signature.split("\\(", 2)[0].trim();
        return fold(prefix.substring(prefix.lastIndexOf(' ') + 1));
    }

    private String overview() {
        var report = workspace.report();
        String result = "J’ai identifié " + report.typeCount() + " types Java et " + report.methodCount()
                + " méthodes dans " + report.parsedFiles() + " fichier(s) analysé(s).\n\n"
                + "Le graphe contient " + count(Kind.ENDPOINT) + " routes HTTP, " + count(Kind.ENTITY)
                + " entités JPA et " + graph.cycles().size() + " groupes cycliques.";
        if (report.sourceFiles() == 1) {
            examples();
            return result + "\n\nAvec ce seul fichier, je ne peux pas établir les frontières du système complet ni ses dépendances externes.";
        }
        if (!graph.cycles().isEmpty()) result += "\n\nPoint à défendre devant le jury\n" + cycles();
        else result += "\n\n" + options.justification();
        examples();
        return result;
    }

    private long count(Kind kind) {
        return graph.nodes().stream().filter(n -> n.kind() == kind).count();
    }

    private String dependencies() {
        if (!graph.cycles().isEmpty()) return cycles() + "\n\n" + metric("calls");
        return metric("cbo") + "\n\n" + metric("calls");
    }

    private String concentrated() {
        var central = graph.nodes().stream().filter(Node::concentrated).toList();
        central.stream().limit(3).forEach(node -> cite(node.source()));
        return (central.isEmpty() ? "Aucune classe ne dépasse les seuils de concentration."
                : "Classes à examiner : " + names(central) + ".")
                + " Le diagnostic combine le nombre de méthodes, les dépendances sortantes et le manque de cohésion. Il reste à vérifier les responsabilités métier.";
    }

    private String names(List<Node> items) {
        return items.stream().limit(8).map(Node::label).distinct().collect(Collectors.joining(", "))
                + (items.size() > 8 ? "…" : "");
    }

    private String cycles() {
        if (graph.cycles().isEmpty()) {
            examples();
            return "Aucun cycle entre types n’est visible dans les dépendances résolues. Des appels dynamiques ou des modules absents peuvent en masquer.";
        }
        List<String> component = subject == null ? graph.cycles().getFirst()
                : graph.cycles().stream().filter(c -> c.contains(subject.id())).findFirst().orElse(List.of());
        if (component.isEmpty()) {
            cite(subject.source());
            return subject.label() + " ne fait partie d’aucun groupe cyclique observé.";
        }
        var ids = new HashSet<>(component);
        var links = graph.edges().stream().filter(e -> ids.contains(e.source()) && ids.contains(e.target()))
                .sorted(Comparator.comparingInt(e -> e.relation() == Relation.CALL ? 0 : 1)).toList();
        if (subject == null) subject = nodes.get(component.getFirst());
        var facts = new LinkedHashSet<String>();
        var directions = new HashSet<List<String>>();
        for (Edge link : links) {
            if (!directions.add(List.of(link.source(), link.target()))) continue;
            if (facts.add(edgeText(link))) cite(link.evidence());
            if (facts.size() == 4) break;
        }
        return "Groupe cyclique · " + names(component.stream().map(nodes::get).toList()) + "\n"
                + String.join("\n", facts) + "\n\nUne dépendance revient au point de départ. Si elle traverse une frontière de service, une panne peut se propager dans les deux sens."
                + "\n\nÀ vérifier : peut-on remplacer le retour par un événement ou confier la décision à un seul service ?";
    }

    private String edgeText(Edge edge) {
        if (edge.relation() == Relation.CALL) {
            var call = workspace.report().types().stream().filter(t -> t.id().equals(edge.source()))
                    .flatMap(t -> t.methods().stream()).flatMap(m -> m.calls().stream())
                    .filter(c -> edge.target().equals(c.targetTypeId()) && c.source().equals(edge.evidence())).findFirst();
            if (call.isPresent()) return "• " + nodes.get(edge.source()).label() + " appelle "
                    + nodes.get(edge.target()).label() + "." + call.get().name() + "().";
        }
        String verb = switch (edge.relation()) {
            case CALL -> "appelle";
            case INHERITS -> "hérite de ou implémente";
            case MANAGES -> "gère";
            case READ -> "lit";
            case WRITE -> "écrit dans";
            default -> "référence";
        };
        return "• " + nodes.get(edge.source()).label() + " " + verb + " " + nodes.get(edge.target()).label() + ".";
    }

    private String relationship(Node a, Node b) {
        var ids = Set.of(a.id(), b.id());
        var links = graph.edges().stream().filter(e -> ids.contains(e.source()) && ids.contains(e.target())).toList();
        if (links.isEmpty()) {
            cite(a.source());
            cite(b.source());
            return "Je ne vois pas de relation directe entre " + a.label() + " et " + b.label() + " dans le graphe analysé.";
        }
        links.stream().limit(5).forEach(e -> cite(e.evidence()));
        return links.stream().map(this::edgeText).distinct().collect(Collectors.joining("\n"));
    }

    private String describe(Node node, String query) {
        var words = new HashSet<>(Arrays.asList(query.split("[^\\p{L}\\p{N}_$]+")));
        if (node.kind() == Kind.PACKAGE) {
            var types = graph.nodes().stream().filter(n -> CodeGraph.isType(n) && n.packageName().equals(node.packageName())).toList();
            types.stream().limit(3).forEach(n -> cite(n.source()));
            return "Package " + node.label() + " · " + types.size() + " types\n" + names(types);
        }
        if (node.kind() == Kind.ENDPOINT) {
            cite(node.source());
            return node.label() + " est déclaré dans " + node.detail() + ".";
        }
        var type = workspace.report().types().stream().filter(t -> t.id().equals(node.id())).findFirst();
        var service = scenario.services().stream().filter(s -> s.id().equals(scenario.assignment().get(node.id()))).findFirst();
        String text = node.detail() + (node.kind() == Kind.ENTITY ? " · entité JPA" : "")
                + service.map(s -> "\nService candidat · " + s.name()).orElse("");
        if (node.table() != null) text += "\nTable déclarée · " + node.table();
        var relevant = graph.edges().stream().filter(e -> e.relation() != Relation.CONTAINS &&
                        (e.source().equals(node.id()) || e.target().equals(node.id())))
                .sorted(Comparator.comparingInt(e -> e.relation() == Relation.CALL ? 0 : 1)).toList();
        if (type.isPresent() && !type.get().methods().isEmpty()) {
            var methods = type.get().methods();
            var requested = methods.stream().filter(m -> m.kind().equals("METHOD")
                    && words.contains(methodName(m.signature()))).findFirst();
            if (requested.isPresent()) {
                var method = requested.get();
                cite(method.source());
                var calls = method.calls().stream().limit(6).map(call -> {
                    cite(call.source());
                    return "• " + (call.target() == null ? call.name() + " · cible non résolue" : call.target());
                }).collect(Collectors.joining("\n"));
                return text + "\n\n" + method.signature() + (calls.isBlank() ? "\nAucun appel détecté dans cette méthode."
                        : "\nAppels relevés dans le code\n" + calls);
            }
            text += "\n\nMéthodes et constructeurs\n" + methods.stream().limit(5)
                    .map(m -> "• " + m.signature()).collect(Collectors.joining("\n"));
            if (query.contains("methode") || relevant.isEmpty()) methods.stream().limit(3).forEach(m -> cite(m.source()));
        }
        cite(node.source());
        var facts = new LinkedHashSet<String>();
        for (var link : relevant) {
            if (facts.add(edgeText(link))) cite(link.evidence());
            if (facts.size() == 5) break;
        }
        text += facts.isEmpty() ? "\n\nAucune dépendance directe vers un autre type du projet n’a été résolue."
                : "\n\nRelations observées\n" + String.join("\n", facts);
        if (node.cyclic()) text += "\n\nCe type participe à un cycle. Il faut vérifier les dépendances dans les deux sens avant de l’extraire.";
        return text;
    }

    private String inventory(Kind kind) {
        var items = graph.nodes().stream().filter(n -> n.kind() == kind).toList();
        String title = kind == Kind.ENDPOINT ? "Routes HTTP détectées" : "Entités JPA détectées";
        if (items.isEmpty()) return title + " · 0\nLeur absence dans les sources fournies ne prouve pas leur absence à l’exécution.";
        items.stream().limit(5).forEach(n -> cite(n.source()));
        return title + " · " + items.size() + "\n\n" + items.stream().limit(10)
                .map(n -> "• " + n.label() + (kind == Kind.ENDPOINT ? " — " + nodes.get(n.parentId()).label()
                        : n.table() == null ? " — table non explicite" : " — " + n.table()))
                .collect(Collectors.joining("\n")) + (items.size() > 10 ? "\nExtrait de la liste complète." : "");
    }

    private String metric(String id) {
        var after = scenario.metrics().after().metrics().stream().filter(m -> m.id().equals(id)).findFirst().orElseThrow();
        String text = after.name() + " · proposition " + strategy + "\nAvant (packages) : "
                + number(scenario.metrics().before().value(id)) + "   →   Après (services) : " + number(after.value())
                + "\n" + after.description();
        var evidence = after.contributors().stream().limit(3).toList();
        evidence.forEach(item -> cite(item.source()));
        if (!evidence.isEmpty()) text += "\n" + evidence.stream().map(item -> "• " + item.label()).collect(Collectors.joining("\n"));
        else examples();
        return text;
    }

    private String debate(String query) {
        var requested = Pattern.compile("\\b(?:proposition|option|strategie|approche|scenario)\\s+([abc])\\b").matcher(query);
        String id = requested.find() && !query.contains("compar") && !query.contains("trois")
                ? requested.group(1).toUpperCase(Locale.ROOT) : query.contains("leiden") ? "C" : query.contains("ddd") ? "A" : null;
        var blocks = new ArrayList<String>();
        var reference = options.proposals().getFirst();
        for (var proposal : options.proposals()) {
            if (id != null && !id.equals(proposal.id())) continue;
            String score = proposal.score() == null ? "score indisponible" : number(proposal.score()) + "/100";
            var snapshot = proposal.metrics();
            snapshot.metrics().stream().filter(m -> m.id().equals("calls") || m.id().equals("shared"))
                    .flatMap(m -> m.contributors().stream()).limit(2).forEach(item -> cite(item.source()));
            String difference = "";
            if (proposal != reference && proposal.score() != null) {
                var changed = graph.edges().stream().filter(e -> e.relation() != Relation.CONTAINS)
                        .filter(e -> Objects.equals(reference.assignment().get(e.source()), reference.assignment().get(e.target()))
                                != Objects.equals(proposal.assignment().get(e.source()), proposal.assignment().get(e.target())))
                        .min(Comparator.comparingInt(e -> e.relation() == Relation.CALL ? 0 : 1));
                if (changed.isPresent()) {
                    var edge = changed.get();
                    boolean same = Objects.equals(proposal.assignment().get(edge.source()), proposal.assignment().get(edge.target()));
                    difference = "\nPar rapport à A, " + nodes.get(edge.source()).label() + " et " + nodes.get(edge.target()).label()
                            + (same ? " se retrouvent dans le même service." : " passent dans deux services distincts.");
                    cite(edge.evidence());
                }
            }
            blocks.add(proposal.id() + " · " + proposal.title() + " · " + score
                    + "\n" + proposal.services().size() + " services candidats, " + number(snapshot.value("calls"))
                    + " appels interservices, " + number(snapshot.value("shared")) + " entités partagées."
                    + "\n" + (proposal.score() == null ? "Limite : " + proposal.method() : "Pour : " + proposal.advantages().getFirst())
                    + "\nContre : " + proposal.disadvantages().getFirst() + difference);
        }
        examples();
        String conclusion = options.recommendedId() == null ? options.justification()
                : "Recommandation · " + options.recommendedId() + "\n" + options.justification();
        if (query.contains("score") || query.contains("calcul")) conclusion += "\n" + options.rubric();
        if (options.proposals().stream().anyMatch(p -> p.id().equals(strategy) && !p.assignment().equals(scenario.assignment())))
            conclusion += "\nCes scores concernent les partitions initiales. Les métriques de la simulation tiennent compte de vos déplacements.";
        return String.join("\n\n", blocks) + "\n\n" + conclusion;
    }

    private record Concept(String label, String pattern) {}
    private record Exercise(String question, String correction, List<Concept> concepts) {}

    private Reply defense(int index, boolean answering, String answer) {
        var rounds = new ArrayList<Exercise>();
        if (!graph.cycles().isEmpty()) {
            var group = graph.cycles().getFirst().stream().map(nodes::get).toList();
            rounds.add(new Exercise("Quel risque pose le cycle entre " + names(group) + " si on sépare ces types ? Comment le rompre ?",
                    "Un appel de retour peut rendre les services dépendants l’un de l’autre. Déléguez la décision à un seul responsable ou publiez un événement, puis vérifiez la cohérence des données.",
                    List.of(new Concept("dépendance réciproque", "cycl|recipro|mutuel|coupl|depend|retour|boucle"),
                            new Concept("solution pour rompre le cycle", "evenement|asynchron|contrat|interface|invers|orchestr|responsab|decoupl|event"))));
        }
        if (options.recommendedId() != null) {
            rounds.add(new Exercise("Pourquoi retenir la proposition " + options.recommendedId() + " ? Quel point faut-il encore vérifier avec le métier ?",
                    options.justification() + " Le score ne prouve pas l’autonomie métier. Validez la propriété des données et les transactions.",
                    List.of(new Concept("critère mesuré", "modular|travers|score|appel|cycle|partag|coupl"),
                            new Concept("validation métier", "metier|propriet|transaction|donn[eé]|expert|responsabil"))));
        }
        rounds.add(new Exercise("Quelles sont les limites de cette analyse statique" + (workspace.report().sourceFiles() == 1 ? " sur un fichier isolé" : "") + " ?",
                "Les sources révèlent des relations possibles. Les bibliothèques absentes et les appels dynamiques peuvent en masquer. Pour connaître la fréquence ou la latence, il faut observer le système en exécution.",
                List.of(new Concept("dépendances invisibles", "externe|absen|incomplet|dynamique|reflex|manqu|bibliothe|autre|module"),
                        new Concept("mesures en exécution", "frequen|latence|execution|runtime|trafic|trace|performance|mesur"))));
        rounds.add(new Exercise("Que mesure l’instabilité d’un service ? Que se passe-t-il si Ca et Ce sont tous les deux nuls ?",
                "I = Ce / (Ca + Ce). Plus la part de dépendances sortantes est forte, plus l’unité dépend de son environnement. Si Ca et Ce valent zéro, le rapport est indéfini et exclu de la moyenne.",
                List.of(new Concept("dépendances sortantes", "sortant|efferent|ce\\s*/"),
                        new Concept("cas sans couplage", "indefini|non defini|impossible|exclu|non mesurable|non calculable|division par zero"))));
        rounds.add(new Exercise("Le projet exporté compile. Que faut-il encore démontrer avant de migrer en production ?",
                "Vérifiez les contrats entre services, l’intégrité des données et les transactions. Exécutez les tests d’intégration et préparez un retour arrière.",
                List.of(new Concept("contrats et tests", "test|contrat|integration|api"),
                        new Concept("données et retour arrière", "donnee|transaction|coheren|rollback|retour|repli"))));
        if (index < 0 || index >= rounds.size()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Question de soutenance inconnue.");
        Exercise round = rounds.get(index);
        if (index == 0 && !graph.cycles().isEmpty()) cycles();
        else if (round.question().contains("instabilité")) metric("instability");
        else if (round.question().contains("proposition")) metric("calls");
        else examples();
        var defense = new Defense(index, rounds.size(), !answering, round.question());
        if (!answering) return reply(round.question(), defense);
        var present = new ArrayList<String>();
        var missing = new ArrayList<String>();
        for (Concept concept : round.concepts()) {
            boolean found = Pattern.compile("\\b(?:" + concept.pattern() + ")").matcher(answer).find();
            (found ? present : missing).add(concept.label());
        }
        String feedback = present.isEmpty() ? "" : "Notions évoquées : " + String.join(", ", present) + ".\n";
        if (!missing.isEmpty()) feedback += "À préciser : " + String.join(", ", missing) + ".\n";
        return reply(feedback + "\nRéponse attendue\n" + round.correction(), defense);
    }
}
