package fr.neonsplit.analysis;

import java.util.List;

public record AnalysisReport(
        int sourceFiles,
        int parsedFiles,
        int typeCount,
        int methodCount,
        int resolvedCalls,
        int unresolvedCalls,
        List<String> mavenDescriptors,
        List<TypeInfo> types,
        List<Diagnostic> diagnostics,
        List<String> limitations
) {
    public record SourceRange(String file, int startLine, int endLine) {}

    public record TypeInfo(String id, String name, String qualifiedName, String kind, String packageName,
                           SourceRange source, List<MethodInfo> methods) {}

    public record MethodInfo(String signature, String kind, SourceRange source, List<CallSite> calls) {}

    public record CallSite(String name, String target, String targetTypeId, SourceRange source) {}

    public record Diagnostic(SourceRange source, String detail) {}
}
