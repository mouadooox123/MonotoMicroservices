package fr.neonsplit.ingestion;

import java.util.List;

public record SourceBundle(List<SourceFile> files, List<String> mavenDescriptors) {
    public record SourceFile(String path, byte[] bytes) {}
}
