package fr.neonsplit.export;

import com.github.javaparser.JavaParser;
import com.github.javaparser.ParserConfiguration;
import com.github.javaparser.ast.CompilationUnit;
import com.github.javaparser.ast.body.MethodDeclaration;
import com.github.javaparser.ast.body.Parameter;
import com.github.javaparser.ast.body.RecordDeclaration;
import com.github.javaparser.ast.expr.AnnotationExpr;
import com.github.javaparser.ast.expr.Expression;
import fr.neonsplit.graph.CodeGraph.Node;

import java.util.*;
import java.util.regex.Pattern;

/** Static Spring MVC hints. Unresolved types deliberately keep an open schema. */
final class SpringContracts {
    private static final String MVC = "org.springframework.web.bind.annotation.";
    private static final Pattern VARIABLE = Pattern.compile("\\{([^{}:]+)\\}");
    private final JavaParser parser = new JavaParser(new ParserConfiguration()
            .setLanguageLevel(ParserConfiguration.LanguageLevel.JAVA_25).setAttributeComments(false));
    private final Map<String, String> sources;
    private final Map<String, Optional<CompilationUnit>> parsed = new HashMap<>();

    SpringContracts(Map<String, String> sources) {
        this.sources = sources;
    }

    Map<String, Object> operation(Node endpoint) {
        Map<String, Object> operation = new LinkedHashMap<>();
        operation.put("summary", endpoint.label());
        var source = endpoint.source();
        operation.put("description", "Contrat à valider. Voir " + source.file() + " à la ligne " + source.startLine() + ".");
        operation.put("responses", Map.of("default", Map.of("description", "Statut et réponse à valider")));
        Map<String, Map<String, Object>> parameters = new LinkedHashMap<>();
        var pathVariables = VARIABLE.matcher(endpoint.httpPath());
        while (pathVariables.find()) {
            String name = pathVariables.group(1);
            parameters.put("path:" + name, parameter(name, "path", true, Map.of()));
        }
        var unit = parsed.computeIfAbsent(source.file(), path -> {
            var result = parser.parse(sources.getOrDefault(path, ""));
            return result.isSuccessful() ? result.getResult() : Optional.empty();
        });
        if (unit.isPresent()) {
            var methods = unit.get().findAll(MethodDeclaration.class).stream().filter(method -> method.getAnnotations().stream()
                    .anyMatch(a -> a.getNameAsString().endsWith("Mapping") && a.getBegin().map(p -> p.line == source.startLine()).orElse(false))).toList();
            if (methods.size() == 1) {
                var method = methods.getFirst();
                operation.put("x-java-return-type", method.getTypeAsString());
                for (Parameter p : method.getParameters()) {
                    for (AnnotationExpr annotation : p.getAnnotations()) {
                        String kind = annotation.getName().getIdentifier();
                        if (!springBinding(unit.get(), annotation, kind)) continue;
                        boolean required = attribute(annotation, "required").filter(Expression::isBooleanLiteralExpr)
                                .map(e -> e.asBooleanLiteralExpr().getValue()).orElse(true);
                        if (kind.equals("RequestBody")) {
                            operation.put("requestBody", Map.of("required", required, "content",
                                    Map.of("application/json", Map.of("schema", schema(unit.get(), p.getTypeAsString())))));
                            continue;
                        }
                        String location = switch (kind) {
                            case "PathVariable" -> "path";
                            case "RequestParam" -> "query";
                            case "RequestHeader" -> "header";
                            default -> "";
                        };
                        if (location.isEmpty()) continue;
                        var explicit = attribute(annotation, "name").or(() -> attribute(annotation, "value"));
                        if (explicit.isPresent() && !explicit.get().isStringLiteralExpr()) continue;
                        String name = explicit.map(e -> e.asStringLiteralExpr().asString()).filter(s -> !s.isBlank()).orElse(p.getNameAsString());
                        String key = location + ":" + name;
                        if (location.equals("path") && !parameters.containsKey(key)) continue;
                        required = location.equals("path") || (required && attribute(annotation, "defaultValue").isEmpty());
                        parameters.put(key, parameter(name, location, required, schema(unit.get(), p.getTypeAsString())));
                    }
                }
            }
        }
        if (!parameters.isEmpty()) operation.put("parameters", List.copyOf(parameters.values()));
        return operation;
    }

    private boolean springBinding(CompilationUnit unit, AnnotationExpr a, String kind) {
        if (!a.getNameAsString().equals(kind)) return a.getNameAsString().equals(MVC + kind);
        return unit.getImports().stream().anyMatch(i -> !i.isStatic() && (i.isAsterisk()
                ? (i.getNameAsString() + ".").equals(MVC) : i.getNameAsString().equals(MVC + kind)));
    }

    private Optional<Expression> attribute(AnnotationExpr a, String name) {
        if (a.isSingleMemberAnnotationExpr() && name.equals("value")) return Optional.of(a.asSingleMemberAnnotationExpr().getMemberValue());
        if (!a.isNormalAnnotationExpr()) return Optional.empty();
        return a.asNormalAnnotationExpr().getPairs().stream().filter(p -> p.getNameAsString().equals(name))
                .map(p -> p.getValue()).findFirst();
    }

    private Map<String, Object> parameter(String name, String location, boolean required, Map<String, Object> schema) {
        return Map.of("name", name, "in", location, "required", required, "schema", schema);
    }

    private Map<String, Object> schema(CompilationUnit unit, String type) {
        var basic = scalar(type);
        if (!basic.isEmpty()) return basic;
        var records = unit.findAll(RecordDeclaration.class).stream().filter(r -> r.getNameAsString().equals(type)).toList();
        if (records.size() != 1) return Map.of("x-java-type", type);
        var record = records.getFirst();
        Map<String, Object> properties = new LinkedHashMap<>();
        if (!record.getAnnotations().isEmpty() || record.getParameters().stream().anyMatch(p -> !p.getAnnotations().isEmpty()))
            return Map.of("x-java-type", type);
        for (var component : record.getParameters()) {
            var schema = scalar(component.getTypeAsString());
            properties.put(component.getNameAsString(), schema.isEmpty() ? Map.of("x-java-type", component.getTypeAsString()) : schema);
        }
        return Map.of("type", "object", "properties", properties, "x-java-type", type);
    }

    private Map<String, Object> scalar(String type) {
        return switch (type.replaceFirst("^java\\.lang\\.", "")) {
            case "String", "char", "Character" -> Map.of("type", "string");
            case "boolean", "Boolean" -> Map.of("type", "boolean");
            case "short", "Short", "int", "Integer", "byte", "Byte" -> Map.of("type", "integer", "format", "int32");
            case "long", "Long" -> Map.of("type", "integer", "format", "int64");
            case "float", "Float" -> Map.of("type", "number", "format", "float");
            case "double", "Double" -> Map.of("type", "number", "format", "double");
            default -> Map.of();
        };
    }
}
