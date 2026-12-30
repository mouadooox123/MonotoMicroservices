package fr.neonsplit.ingestion;

import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.zip.CRC32;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

import static fr.neonsplit.ingestion.SourceBundle.SourceFile;

@Component
public class ArchiveReader {
    public static final int MAX_UPLOAD_BYTES = 16 * 1024 * 1024;
    static final int MAX_EXPANDED_BYTES = 32 * 1024 * 1024;
    static final int MAX_SOURCE_BYTES = 512 * 1024;
    private static final int MAX_ALL_SOURCE_BYTES = 8 * 1024 * 1024;
    static final int MAX_ENTRIES = 2_000;
    private static final Set<String> IGNORED_DIRECTORIES = Set.of(".git", ".idea", "target", "node_modules");

    public SourceBundle read(Path upload, UploadKind kind, String filename) throws IOException {
        if (kind == UploadKind.JAVA) {
            if (Files.size(upload) > MAX_SOURCE_BYTES) {
                throw new InvalidUploadException("Un fichier Java est limité à 512 Kio.");
            }
            return new SourceBundle(List.of(new SourceFile(filename, Files.readAllBytes(upload))), List.of());
        }

        List<SourceFile> sources = new ArrayList<>();
        List<String> descriptors = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        byte[] buffer = new byte[8192];
        long expandedBytes = 0;
        long sourceBytes = 0;
        try (ZipFile zip = new ZipFile(upload.toFile())) {
            if (zip.size() > MAX_ENTRIES) {
                throw new InvalidUploadException("L’archive est limitée à 2 000 entrées.");
            }
            var entries = zip.entries();
            while (entries.hasMoreElements()) {
                var entry = entries.nextElement();
                String path = validatePath(entry.getName(), entry.isDirectory());
                if (!seen.add(path)) {
                    throw new InvalidUploadException("L’archive contient des chemins en double.");
                }
                boolean projectFile = !entry.isDirectory() && !ignored(path);
                boolean java = projectFile && path.toLowerCase(Locale.ROOT).endsWith(".java");
                if (projectFile && (path.equals("pom.xml") || path.endsWith("/pom.xml"))) {
                    descriptors.add(path);
                }
                if (entry.getSize() > MAX_EXPANDED_BYTES - expandedBytes) {
                    throw expandedLimit();
                }
                ByteArrayOutputStream source = java ? new ByteArrayOutputStream() : null;
                CRC32 crc = new CRC32();
                long size = 0;
                try (InputStream stream = zip.getInputStream(entry)) {
                    int count;
                    while ((count = stream.read(buffer)) != -1) {
                        size += count;
                        expandedBytes += count;
                        if (expandedBytes > MAX_EXPANDED_BYTES) {
                            throw expandedLimit();
                        }
                        if (source != null) {
                            sourceBytes += count;
                            if (sourceBytes > MAX_ALL_SOURCE_BYTES) {
                                throw new InvalidUploadException("Les sources Java de l’archive sont limitées à 8 Mio au total.");
                            }
                            if (size > MAX_SOURCE_BYTES) {
                                throw new InvalidUploadException("Un fichier Java dans l’archive dépasse 512 Kio.");
                            }
                            source.write(buffer, 0, count);
                        }
                        crc.update(buffer, 0, count);
                    }
                }
                if (size != entry.getSize() || crc.getValue() != entry.getCrc()) {
                    throw new InvalidUploadException("Une entrée de l’archive est endommagée.");
                }
                if (source != null) {
                    sources.add(new SourceFile(path, source.toByteArray()));
                }
            }
        } catch (ZipException failure) {
            throw new InvalidUploadException("Archive ZIP illisible ou méthode de compression non prise en charge.");
        }

        boolean hasMavenLayout = sources.stream().anyMatch(file -> productionJava(file.path()));
        if (hasMavenLayout) {
            sources.removeIf(file -> !productionJava(file.path()));
        } else {
            sources.removeIf(file -> ("/" + file.path()).contains("/src/test/"));
        }
        if (sources.isEmpty()) {
            throw new InvalidUploadException("Aucun fichier source Java à analyser dans l’archive.");
        }
        sources.sort(Comparator.comparing(SourceFile::path));
        descriptors.sort(String::compareTo);
        return new SourceBundle(List.copyOf(sources), List.copyOf(descriptors));
    }

    private static String validatePath(String path, boolean directory) {
        String name = directory ? path.substring(0, path.length() - 1) : path;
        if (name.length() > 1024 || name.contains("\\") || name.contains(":")
                || name.codePoints().anyMatch(Character::isISOControl)) {
            throw unsafePath();
        }
        for (String component : name.split("/", -1)) {
            if (component.isBlank() || component.equals(".") || component.equals("..")) {
                throw unsafePath();
            }
        }
        return name;
    }

    private static boolean ignored(String path) {
        for (String part : path.split("/")) {
            if (IGNORED_DIRECTORIES.contains(part)) {
                return true;
            }
        }
        return false;
    }

    private static boolean productionJava(String path) {
        return ("/" + path).contains("/src/main/java/");
    }

    private static InvalidUploadException unsafePath() {
        return new InvalidUploadException("L’archive contient un chemin non autorisé.");
    }

    private static InvalidUploadException expandedLimit() {
        return new InvalidUploadException("L’archive dépasse 32 Mio après décompression.");
    }
}
