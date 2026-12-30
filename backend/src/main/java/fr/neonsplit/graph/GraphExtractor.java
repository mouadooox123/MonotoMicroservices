package fr.neonsplit.graph;

import com.github.javaparser.ast.CompilationUnit;
import com.github.javaparser.ast.NodeList;
import com.github.javaparser.ast.body.CallableDeclaration;
import com.github.javaparser.ast.body.ClassOrInterfaceDeclaration;
import com.github.javaparser.ast.body.MethodDeclaration;
import com.github.javaparser.ast.body.TypeDeclaration;
import com.github.javaparser.ast.expr.AnnotationExpr;
import com.github.javaparser.ast.expr.Expression;
import com.github.javaparser.ast.expr.FieldAccessExpr;
import com.github.javaparser.ast.expr.MethodCallExpr;
import com.github.javaparser.ast.expr.NameExpr;
import com.github.javaparser.ast.type.ClassOrInterfaceType;
import fr.neonsplit.analysis.AnalysisReport;
import fr.neonsplit.analysis.AnalysisReport.SourceRange;
import org.jgrapht.alg.connectivity.ConnectivityInspector;
import org.jgrapht.alg.connectivity.KosarajuStrongConnectivityInspector;
import org.jgrapht.graph.DefaultDirectedGraph;
import org.jgrapht.graph.DefaultEdge;
import org.jgrapht.graph.SimpleGraph;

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
import java.util.function.Predicate;

import static fr.neonsplit.graph.CodeGraph.*;

public final class GraphExtractor {
    public record SourceType(AnalysisReport.TypeInfo info, TypeDeclaration<?> declaration) {}
    private record ResourceEndpoint(String method, String path, SourceRange evidence) {}

    private static final Map<String, String> MAPPINGS = Map.of(
            "GetMapping", "GET", "PostMapping", "POST", "PutMapping", "PUT",
            "PatchMapping", "PATCH", "DeleteMapping", "DELETE", "RequestMapping", "ANY");
    private static final Set<String> REPOSITORIES = Set.of("JpaRepository", "CrudRepository", "ListCrudRepository",
            "PagingAndSortingRepository", "Repository", "JpaSpecificationExecutor");

    public CodeGraph extract(List<SourceType> types) {
        Map<String, Node> nodes = new LinkedHashMap<>();
        Map<String, String> uniqueIds = uniqueIds(types);
        Map<String, String> managedEntities = new HashMap<>();
        Map<String, Integer> lcom = new LinkedHashMap<>();
        List<Edge> edges = new ArrayList<>();
        Set<String> seenDependencies = new HashSet<>();
        int nextCall = 0;
        for (SourceType type : types) {
            var info = type.info();
            String packageId = "package:" + info.packageName();
            nodes.computeIfAbsent(packageId, ignored -> new Node(packageId,
                    info.packageName().isEmpty() ? "Package par défaut" : info.packageName(),
                    Kind.PACKAGE, info.packageName(), null, null, "Package", false, false, false, null, null, null));
            boolean entity = annotation(type.declaration(), "Entity", ".persistence.").isPresent();
            String table = annotation(type.declaration(), "Table", ".persistence.")
                    .flatMap(value -> valueOf(value, "name").stream().flatMap(expr -> literals(expr).stream()).findFirst())
                    .filter(name -> !name.isBlank()).orElse(null);
            boolean abstractType = type.declaration() instanceof ClassOrInterfaceDeclaration declaration
                    && (declaration.isInterface() || declaration.isAbstract());
            nodes.put(info.id(), new Node(info.id(), info.name(), entity ? Kind.ENTITY : Kind.CLASS,
                    info.packageName(), packageId, info.source(), info.qualifiedName(), false, false, abstractType,
                    null, null, table, simpleLauncher(type.declaration())));
            edges.add(new Edge("contains:" + info.id(), packageId, info.id(), Relation.CONTAINS, info.source()));
            for (var endpoint : endpoints(type)) {
                String endpointId = "route:" + info.id() + ":" + endpoint.evidence().startLine()
                        + ":" + endpoint.method() + ":" + endpoint.path();
                if (nodes.containsKey(endpointId)) continue;
                nodes.put(endpointId, new Node(endpointId, endpoint.method() + " " + endpoint.path(),
                        Kind.ENDPOINT, info.packageName(), info.id(), endpoint.evidence(), info.qualifiedName(),
                        false, false, false, endpoint.method(), endpoint.path(), null));
                edges.add(new Edge("contains:" + endpointId, info.id(), endpointId, Relation.CONTAINS, endpoint.evidence()));
            }
            lcom.put(info.id(), cohesion(type.declaration(), info));
            for (var method : info.methods()) {
                for (var call : method.calls()) {
                    if (call.targetTypeId() != null && !call.targetTypeId().equals(info.id())) {
                        edges.add(new Edge("call:" + nextCall++, info.id(), call.targetTypeId(), Relation.CALL, call.source()));
                    }
                }
            }
            for (var reference : type.declaration().findAll(ClassOrInterfaceType.class)) {
                if (!inside(reference, type.declaration())) continue;
                String target = resolve(reference, info, uniqueIds);
                if (reference.getParentNode().orElse(null) == type.declaration()
                        && REPOSITORIES.contains(reference.getNameAsString())) {
                    reference.getTypeArguments().filter(args -> !args.isEmpty())
                            .map(args -> args.get(0)).filter(argument -> argument.isClassOrInterfaceType())
                            .map(argument -> resolve(argument.asClassOrInterfaceType(), info, uniqueIds))
                            .ifPresent(id -> managedEntities.put(info.id(), id));
                }
                Relation relation = reference.getParentNode().orElse(null) == type.declaration()
                        ? Relation.INHERITS : Relation.TYPE_USE;
                addDependency(edges, seenDependencies, info.id(), target, relation, range(info.source().file(), reference));
            }
        }
        for (SourceType type : types) {
            String id = type.info().id();
            String managed = managedEntities.get(id);
            if (managed != null && nodes.get(managed).kind() == Kind.ENTITY) {
                addDependency(edges, seenDependencies, id, managed, Relation.MANAGES, type.info().source());
            }
            Map<String, String> fields = new HashMap<>();
            for (var field : type.declaration().getFields()) {
                for (var variable : field.getVariables()) {
                    if (variable.getType().isClassOrInterfaceType()) {
                        String repo = resolve(variable.getType().asClassOrInterfaceType(), type.info(), uniqueIds);
                        if (managedEntities.containsKey(repo)) fields.put(variable.getNameAsString(), managedEntities.get(repo));
                    }
                }
            }
            for (var call : type.declaration().findAll(MethodCallExpr.class)) {
                if (!inside(call, type.declaration()) || call.getScope().isEmpty()) continue;
                String scope = call.getScope().orElseThrow().toString().replaceFirst("^this\\.", "");
                String entityId = fields.get(scope);
                if (entityId == null || nodes.get(entityId).kind() != Kind.ENTITY) continue;
                String name = call.getNameAsString();
                if (name.matches("(?i)^(save|delete|flush|update|persist|remove).*")) {
                    addDependency(edges, seenDependencies, id, entityId, Relation.WRITE, range(type.info().source().file(), call));
                } else if (name.matches("(?i)^(find|get|exists|count|read|query).*")) {
                    addDependency(edges, seenDependencies, id, entityId, Relation.READ, range(type.info().source().file(), call));
                }
            }
        }
        return withDiagnostics(nodes, edges, lcom, types);
    }

    private Map<String, String> uniqueIds(List<SourceType> types) {
        Map<String, String> ids = new TreeMap<>();
        Set<String> duplicates = new HashSet<>();
        for (var type : types) {
            String name = type.info().qualifiedName();
            if (ids.putIfAbsent(name, type.info().id()) != null) duplicates.add(name);
        }
        duplicates.forEach(ids::remove);
        return ids;
    }

    private String resolve(ClassOrInterfaceType reference, AnalysisReport.TypeInfo owner, Map<String, String> ids) {
        String text = reference.getNameWithScope();
        if (ids.containsKey(text)) return ids.get(text);
        String relative = owner.packageName().isEmpty() ? text : owner.packageName() + "." + text;
        if (ids.containsKey(relative)) return ids.get(relative);
        CompilationUnit unit = reference.findCompilationUnit().orElse(null);
        if (unit != null) {
            for (var imported : unit.getImports()) {
                if (imported.isStatic()) continue;
                String name = imported.getNameAsString();
                if (!imported.isAsterisk() && name.endsWith("." + text)) return ids.get(name);
                if (imported.isAsterisk() && ids.containsKey(name + "." + text)) return ids.get(name + "." + text);
            }
        }
        try {
            var resolved = reference.resolve();
            return resolved.isReferenceType() ? ids.get(resolved.asReferenceType().getQualifiedName()) : null;
        } catch (RuntimeException unknown) {
            return null;
        }
    }

    private boolean inside(com.github.javaparser.ast.Node node, TypeDeclaration<?> owner) {
        return node.findAncestor(TypeDeclaration.class).orElse(null) == owner;
    }

    private void addDependency(List<Edge> edges, Set<String> seen, String from, String to,
                               Relation relation, SourceRange evidence) {
        if (to == null || to.equals(from)) return;
        String key = relation + ":" + from + ">" + to + ":" + evidence.startLine();
        if (seen.add(key)) edges.add(new Edge(key, from, to, relation, evidence));
    }

    private boolean simpleLauncher(TypeDeclaration<?> type) {
        if (type.getAnnotations().size() != 1 || type.getMembers().size() != 1 || type.getMethods().size() != 1
                || !(type instanceof ClassOrInterfaceDeclaration cls) || cls.isInterface()
                || !cls.getExtendedTypes().isEmpty() || !cls.getImplementedTypes().isEmpty()
                || type.findCompilationUnit().map(unit -> unit.getTypes().size() != 1).orElse(true)
                || annotation(type, "SpringBootApplication", "org.springframework.boot.autoconfigure")
                        .filter(AnnotationExpr::isMarkerAnnotationExpr).isEmpty()) return false;
        MethodDeclaration main = type.getMethods().getFirst();
        if (!main.isPublic() || !main.isStatic() || !main.getType().isVoidType() || !main.getNameAsString().equals("main")
                || !main.getAnnotations().isEmpty() || main.getParameters().size() != 1
                || !main.getParameter(0).getTypeAsString().equals("String[]") || main.getBody().isEmpty()) return false;
        var body = main.getBody().get().getStatements();
        if (body.size() != 1 || !body.get(0).isExpressionStmt()
                || !body.get(0).asExpressionStmt().getExpression().isMethodCallExpr()) return false;
        var call = body.get(0).asExpressionStmt().getExpression().asMethodCallExpr();
        String scope = call.getScope().map(Object::toString).orElse("");
        boolean spring = scope.equals("org.springframework.boot.SpringApplication") || (scope.equals("SpringApplication")
                && type.findCompilationUnit().stream().flatMap(unit -> unit.getImports().stream())
                .anyMatch(i -> !i.isStatic() && (i.isAsterisk() ? i.getNameAsString().equals("org.springframework.boot")
                        : i.getNameAsString().equals("org.springframework.boot.SpringApplication"))));
        return spring && call.getNameAsString().equals("run") && call.getArguments().size() == 2
                && call.getArgument(0).isClassExpr() && call.getArgument(0).asClassExpr().getTypeAsString().equals(type.getNameAsString())
                && call.getArgument(1).isNameExpr() && call.getArgument(1).asNameExpr().getNameAsString().equals(main.getParameter(0).getNameAsString());
    }

    private List<ResourceEndpoint> endpoints(SourceType type) {
        var root = annotation(type.declaration(), "RequestMapping", "org.springframework.web.bind.annotation");
        List<String> parents = root.map(this::paths).orElse(List.of(""));
        List<ResourceEndpoint> result = new ArrayList<>();
        for (MethodDeclaration method : type.declaration().getMethods()) {
            for (AnnotationExpr mapping : method.getAnnotations()) {
                String name = mapping.getName().getIdentifier();
                if (!MAPPINGS.containsKey(name) || !matches(mapping, name, "org.springframework.web.bind.annotation")) continue;
                List<String> verbs = valueOf(mapping, "method").stream()
                        .flatMap(expression -> flatten(expression).stream()).map(Object::toString)
                        .map(value -> value.substring(value.lastIndexOf('.') + 1))
                        .filter(value -> value.matches("GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|TRACE")).toList();
                if (verbs.isEmpty()) verbs = List.of(MAPPINGS.get(name));
                for (String prefix : parents) {
                    for (String suffix : paths(mapping)) {
                        String path = ("/" + prefix + "/" + suffix).replaceAll("/{2,}", "/").replaceAll("(?<=.)/$", "");
                        if (path.contains("${") || path.contains("#{")) continue;
                        for (String verb : verbs) result.add(new ResourceEndpoint(verb, path,
                                range(type.info().source().file(), mapping)));
                    }
                }
            }
        }
        return result;
    }

    private java.util.Optional<AnnotationExpr> annotation(TypeDeclaration<?> type, String name, String namespace) {
        return type.getAnnotations().stream().filter(value -> matches(value, name, namespace)).findFirst();
    }

    private boolean matches(AnnotationExpr annotation, String name, String namespace) {
        String full = annotation.getNameAsString();
        Predicate<String> qualified = value -> value.contains(namespace) && value.endsWith("." + name);
        if (!annotation.getName().getIdentifier().equals(name)) return false;
        if (!full.equals(name)) return qualified.test(full);
        return annotation.findCompilationUnit().stream().flatMap(unit -> unit.getImports().stream()).anyMatch(imported ->
                !imported.isStatic() && (imported.isAsterisk()
                        ? qualified.test(imported.getNameAsString() + "." + name)
                        : qualified.test(imported.getNameAsString())));
    }

    private List<String> paths(AnnotationExpr mapping) {
        var expressions = valueOf(mapping, "path");
        if (expressions.isEmpty()) expressions = valueOf(mapping, "value");
        return expressions.map(this::literals).orElse(List.of(""));
    }

    private java.util.Optional<Expression> valueOf(AnnotationExpr annotation, String key) {
        if (annotation.isSingleMemberAnnotationExpr() && key.equals("value")) {
            return java.util.Optional.of(annotation.asSingleMemberAnnotationExpr().getMemberValue());
        }
        return annotation.toNormalAnnotationExpr().stream().flatMap(value -> value.getPairs().stream())
                .filter(member -> member.getNameAsString().equals(key)).map(member -> member.getValue()).findFirst();
    }

    private List<Expression> flatten(Expression expression) {
        return expression.isArrayInitializerExpr() ? List.copyOf(expression.asArrayInitializerExpr().getValues())
                : List.of(expression);
    }

    private List<String> literals(Expression expression) {
        return flatten(expression).stream().filter(Expression::isStringLiteralExpr)
                .map(value -> value.asStringLiteralExpr().asString()).toList();
    }

    private int cohesion(TypeDeclaration<?> declaration, AnalysisReport.TypeInfo info) {
        var methods = declaration.getMethods().stream().filter(method -> !method.isStatic() && method.getBody().isPresent()).toList();
        var graph = new SimpleGraph<String, DefaultEdge>(DefaultEdge.class);
        Map<String, String> firstAccess = new HashMap<>();
        Set<String> fields = new HashSet<>();
        declaration.getFields().stream().filter(field -> !field.isStatic())
                .forEach(field -> field.getVariables().forEach(variable -> fields.add(variable.getNameAsString())));
        methods.forEach(method -> graph.addVertex(method.getSignature().asString()));
        for (var method : methods) {
            String signature = method.getSignature().asString();
            Set<String> accessed = new LinkedHashSet<>();
            for (var field : method.findAll(FieldAccessExpr.class)) {
                if (field.getScope().isThisExpr() && fields.contains(field.getNameAsString())) accessed.add(field.getNameAsString());
            }
            for (var name : method.findAll(NameExpr.class)) {
                if (!fields.contains(name.getNameAsString())) continue;
                try {
                    if (name.resolve().isField()) accessed.add(name.getNameAsString());
                } catch (RuntimeException unresolved) {
                    // An unresolved symbol is not evidence of field access.
                }
            }
            for (String field : accessed) link(graph, signature, firstAccess.computeIfAbsent(field, ignored -> signature));
            info.methods().stream().filter(candidate -> candidate.signature().equals(signature)).findFirst().ifPresent(candidate -> {
                String prefix = info.qualifiedName() + ".";
                for (var call : candidate.calls()) {
                    if (call.target() == null || !call.target().startsWith(prefix)) continue;
                    String target = call.target().substring(prefix.length()).replaceAll("[a-zA-Z_$][\\w$]*(?:\\.[\\w$]+)+(?=[,>)\\[])", "");
                    // Match the resolved local declaration, keeping overloads distinct when possible.
                    for (var destination : methods) {
                        try {
                            if (destination.resolve().getQualifiedSignature().equals(call.target())) {
                                link(graph, signature, destination.getSignature().asString());
                                break;
                            }
                        } catch (RuntimeException unknown) {
                            if (destination.getSignature().asString().equals(target)) link(graph, signature, target);
                        }
                    }
                }
            });
        }
        return new ConnectivityInspector<>(graph).connectedSets().size();
    }

    private void link(SimpleGraph<String, DefaultEdge> graph, String first, String second) {
        if (!first.equals(second) && graph.containsVertex(second)) graph.addEdge(first, second);
    }

    private CodeGraph withDiagnostics(Map<String, Node> nodes, List<Edge> edges, Map<String, Integer> lcom,
                                      List<SourceType> types) {
        var classes = new DefaultDirectedGraph<String, DefaultEdge>(DefaultEdge.class);
        nodes.values().stream().filter(CodeGraph::isType).forEach(node -> classes.addVertex(node.id()));
        for (var edge : edges) {
            if (classes.containsVertex(edge.source()) && classes.containsVertex(edge.target())) classes.addEdge(edge.source(), edge.target());
        }
        List<List<String>> cycles = new KosarajuStrongConnectivityInspector<>(classes).stronglyConnectedSets().stream()
                .filter(group -> group.size() > 1).map(group -> group.stream().sorted().toList())
                .sorted(Comparator.comparing(List::getFirst)).toList();
        Set<String> cycling = new HashSet<>();
        cycles.forEach(cycling::addAll);
        Map<String, Long> methodCounts = new HashMap<>();
        types.forEach(type -> methodCounts.put(type.info().id(), type.info().methods().stream()
                .filter(method -> method.kind().equals("METHOD")).count()));
        List<Node> marked = nodes.values().stream().map(node -> new Node(node.id(), node.label(), node.kind(),
                node.packageName(), node.parentId(), node.source(), node.detail(), cycling.contains(node.id()),
                isType(node) && methodCounts.getOrDefault(node.id(), 0L) >= 6 && classes.outDegreeOf(node.id()) >= 4
                        && lcom.getOrDefault(node.id(), 0) > 1,
                node.abstractType(), node.httpMethod(), node.httpPath(), node.table(),
                node.bootstrap() && classes.degreeOf(node.id()) == 0)).toList();
        return new CodeGraph(marked, List.copyOf(edges), cycles, lcom);
    }

    private SourceRange range(String path, com.github.javaparser.ast.Node node) {
        return node.getRange().map(range -> new SourceRange(path, range.begin.line, range.end.line))
                .orElse(new SourceRange(path, 1, 1));
    }
}
