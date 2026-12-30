package fr.neonsplit.analysis;

import com.github.javaparser.JavaParser;
import com.github.javaparser.ParserConfiguration;
import com.github.javaparser.ast.Node;
import com.github.javaparser.ast.body.AnnotationDeclaration;
import com.github.javaparser.ast.body.CallableDeclaration;
import com.github.javaparser.ast.body.ClassOrInterfaceDeclaration;
import com.github.javaparser.ast.body.CompactConstructorDeclaration;
import com.github.javaparser.ast.body.EnumDeclaration;
import com.github.javaparser.ast.body.MethodDeclaration;
import com.github.javaparser.ast.body.RecordDeclaration;
import com.github.javaparser.ast.body.TypeDeclaration;
import com.github.javaparser.ast.expr.MethodCallExpr;
import com.github.javaparser.symbolsolver.JavaSymbolSolver;
import com.github.javaparser.symbolsolver.javaparsermodel.JavaParserFacade;
import com.github.javaparser.symbolsolver.resolution.typesolvers.CombinedTypeSolver;
import com.github.javaparser.symbolsolver.resolution.typesolvers.MemoryTypeSolver;
import com.github.javaparser.symbolsolver.resolution.typesolvers.ReflectionTypeSolver;
import fr.neonsplit.ingestion.SourceBundle;
import fr.neonsplit.ingestion.UploadKind;
import fr.neonsplit.graph.GraphExtractor;
import org.springframework.stereotype.Component;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.IntConsumer;

import static fr.neonsplit.analysis.AnalysisReport.*;

@Component
public class JavaSourceAnalyzer {
    private record LocatedType(String path, String packageName, TypeDeclaration<?> declaration) {
        String id() {
            String position = declaration.getBegin().map(begin -> begin.line + ":" + begin.column).orElse("1:1");
            return path + ":" + position + ":" + qualifiedName();
        }

        String qualifiedName() {
            return declaration.getFullyQualifiedName().orElse(declaration.getNameAsString());
        }
    }

    public AnalysisReport analyze(SourceBundle bundle, UploadKind kind, IntConsumer progress) {
        return analyzeWorkspace(bundle, kind, progress).report();
    }

    public Workspace analyzeWorkspace(SourceBundle bundle, UploadKind kind, IntConsumer progress) {
        try {
            return inspect(bundle, kind, progress);
        } finally {
            // JavaParser's shared facade cache holds references to the source type solvers.
            JavaParserFacade.clearInstances();
        }
    }

    private Workspace inspect(SourceBundle bundle, UploadKind kind, IntConsumer progress) {
        MemoryTypeSolver sourceTypes = new MemoryTypeSolver();
        CombinedTypeSolver solver = new CombinedTypeSolver(sourceTypes, new ReflectionTypeSolver(true));
        JavaParser parser = new JavaParser(new ParserConfiguration()
                .setLanguageLevel(ParserConfiguration.LanguageLevel.JAVA_25)
                .setAttributeComments(false)
                .setSymbolResolver(new JavaSymbolSolver(solver)));

        List<LocatedType> declarations = new ArrayList<>();
        List<Diagnostic> diagnostics = new ArrayList<>();
        Map<String, String> sources = new LinkedHashMap<>();
        int parsedFiles = 0;
        int total = bundle.files().size();
        for (int index = 0; index < total; index++) {
            var file = bundle.files().get(index);
            if (parseFile(parser, file, declarations, diagnostics, sources)) {
                parsedFiles++;
            }
            progress.accept(18 + ((index + 1) * 35 / total));
        }

        Map<String, String> indexedTypes = indexTypes(declarations, solver, sourceTypes, diagnostics);
        List<TypeInfo> types = new ArrayList<>();
        int methodCount = 0;
        int resolvedCalls = 0;
        int unresolvedCalls = 0;
        for (int index = 0; index < declarations.size(); index++) {
            LocatedType located = declarations.get(index);
            List<MethodInfo> methods = inspectMembers(located, indexedTypes);
            for (MethodInfo method : methods) {
                if (method.kind().equals("METHOD")) {
                    methodCount++;
                }
                for (CallSite call : method.calls()) {
                    if (call.target() != null) {
                        resolvedCalls++;
                    } else {
                        unresolvedCalls++;
                    }
                }
            }
            types.add(new TypeInfo(located.id(), located.declaration().getNameAsString(), located.qualifiedName(),
                    kindOf(located.declaration()), located.packageName(),
                    sourceRange(located.path(), located.declaration()), methods));
            progress.accept(54 + ((index + 1) * 41 / declarations.size()));
        }

        var report = new AnalysisReport(total, parsedFiles, types.size(), methodCount, resolvedCalls, unresolvedCalls,
                bundle.mavenDescriptors(), types, diagnostics, limitations(kind, bundle, parsedFiles, unresolvedCalls));
        List<GraphExtractor.SourceType> graphSources = new ArrayList<>();
        for (int index = 0; index < declarations.size(); index++) {
            graphSources.add(new GraphExtractor.SourceType(types.get(index), declarations.get(index).declaration()));
        }
        return new Workspace(report, new GraphExtractor().extract(graphSources), sources);
    }

    private boolean parseFile(JavaParser parser, SourceBundle.SourceFile file, List<LocatedType> declarations,
                              List<Diagnostic> diagnostics, Map<String, String> sources) {
        String source;
        try {
            source = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(file.bytes())).toString();
        } catch (CharacterCodingException invalidEncoding) {
            diagnostics.add(new Diagnostic(new SourceRange(file.path(), 1, 1),
                    "Encodage du fichier invalide. Les sources doivent être en UTF-8."));
            return false;
        }
        if (source.startsWith("\uFEFF")) {
            source = source.substring(1);
        }
        var parsed = parser.parse(source);
        for (var problem : parsed.getProblems()) {
            int line = problem.getLocation().flatMap(location -> location.toRange())
                    .map(range -> range.begin.line).orElse(1);
            diagnostics.add(new Diagnostic(new SourceRange(file.path(), line, line),
                    "Syntaxe Java non reconnue à cet emplacement."));
        }
        if (!parsed.isSuccessful()) {
            return false;
        }
        var unit = parsed.getResult().orElseThrow();
        sources.put(file.path(), source);
        // Keep positions for evidence without retaining the parser's linked tokens.
        unit.walk(node -> {
            var range = node.getRange();
            node.setTokenRange(null);
            range.ifPresent(node::setRange);
        });
        String packageName = unit.getPackageDeclaration().map(decl -> decl.getNameAsString()).orElse("");
        for (TypeDeclaration<?> declaration : unit.findAll(TypeDeclaration.class)) {
            declarations.add(new LocatedType(file.path(), packageName, declaration));
        }
        return true;
    }

    private Map<String, String> indexTypes(List<LocatedType> declarations, CombinedTypeSolver solver,
                                          MemoryTypeSolver sourceTypes, List<Diagnostic> diagnostics) {
        Map<String, List<LocatedType>> byName = new LinkedHashMap<>();
        for (LocatedType located : declarations) {
            located.declaration().getFullyQualifiedName().ifPresent(name ->
                    byName.computeIfAbsent(name, ignored -> new ArrayList<>()).add(located));
        }
        Map<String, String> indexed = new LinkedHashMap<>();
        var facade = JavaParserFacade.get(solver);
        for (var entry : byName.entrySet()) {
            LocatedType located = entry.getValue().getFirst();
            if (entry.getValue().size() != 1) {
                diagnostics.add(new Diagnostic(sourceRange(located.path(), located.declaration()),
                        "Type présent dans plusieurs sources : " + entry.getKey() + ". Résolution ambiguë."));
                continue;
            }
            sourceTypes.addDeclaration(entry.getKey(), facade.getTypeDeclaration(located.declaration()));
            indexed.put(entry.getKey(), located.id());
        }
        return indexed;
    }

    private List<MethodInfo> inspectMembers(LocatedType located, Map<String, String> indexedTypes) {
        Map<Node, List<CallSite>> callsByMember = new IdentityHashMap<>();
        for (var member : located.declaration().getMembers()) {
            if (member instanceof CallableDeclaration<?> || member instanceof CompactConstructorDeclaration) {
                callsByMember.put(member, new ArrayList<>());
            }
        }
        for (var call : located.declaration().findAll(MethodCallExpr.class)) {
            Node parent = call.getParentNode().orElse(null);
            while (parent != null && !(parent instanceof TypeDeclaration<?>)) {
                if (parent instanceof CallableDeclaration<?> || parent instanceof CompactConstructorDeclaration) {
                    List<CallSite> calls = callsByMember.get(parent);
                    if (calls != null) {
                        calls.add(resolveCall(call, located.path(), indexedTypes));
                    }
                    break;
                }
                parent = parent.getParentNode().orElse(null);
            }
        }

        List<MethodInfo> methods = new ArrayList<>();
        for (var member : located.declaration().getMembers()) {
            String signature;
            String kind;
            if (member instanceof CallableDeclaration<?> callable) {
                signature = callable.getSignature().asString();
                kind = callable instanceof MethodDeclaration ? "METHOD" : "CONSTRUCTOR";
            } else if (member instanceof CompactConstructorDeclaration constructor) {
                signature = constructor.getNameAsString() + "(…)";
                kind = "CONSTRUCTOR";
            } else {
                continue;
            }
            methods.add(new MethodInfo(signature, kind, sourceRange(located.path(), member), callsByMember.get(member)));
        }
        return methods;
    }

    private CallSite resolveCall(MethodCallExpr call, String path, Map<String, String> indexedTypes) {
        SourceRange source = sourceRange(path, call);
        try {
            var resolved = call.resolve();
            return new CallSite(call.getNameAsString(), resolved.getQualifiedSignature(),
                    indexedTypes.get(resolved.declaringType().getQualifiedName()), source);
        } catch (RuntimeException unresolved) {
            return new CallSite(call.getNameAsString(), null, null, source);
        }
    }

    private static String kindOf(TypeDeclaration<?> type) {
        return switch (type) {
            case ClassOrInterfaceDeclaration declaration -> declaration.isInterface() ? "INTERFACE" : "CLASS";
            case EnumDeclaration ignored -> "ENUM";
            case RecordDeclaration ignored -> "RECORD";
            case AnnotationDeclaration ignored -> "ANNOTATION";
            default -> "TYPE";
        };
    }

    private static SourceRange sourceRange(String path, Node node) {
        return node.getRange().map(range -> new SourceRange(path, range.begin.line, range.end.line))
                .orElseGet(() -> new SourceRange(path, 1, 1));
    }

    private List<String> limitations(UploadKind kind, SourceBundle bundle, int parsedFiles, int unresolvedCalls) {
        List<String> messages = new ArrayList<>();
        if (kind == UploadKind.JAVA) {
            messages.add("Fichier isolé : les classes du reste du projet, les modules Maven et leurs dépendances ne sont pas visibles.");
        } else if (bundle.mavenDescriptors().isEmpty()) {
            messages.add("Aucun pom.xml détecté dans l’archive. La structure Maven ne peut pas être confirmée.");
        }
        if (parsedFiles < bundle.files().size()) {
            messages.add("Les fichiers avec une erreur de syntaxe ou d’encodage sont exclus des compteurs.");
        }
        if (unresolvedCalls > 0) {
            messages.add("Certains appels restent sans cible. La résolution porte sur les sources importées et sur le JDK disponible.");
        }
        messages.add("L’analyse statique ne détermine pas le câblage Spring à l’exécution, les volumes d’appels ni le schéma réel de la base.");
        return List.copyOf(messages);
    }
}
