import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.zip.*;

public final class CompilerWorker {
    private static final Path QUEUE = Path.of("/queue");

    public static void main(String[] args) throws Exception {
        while (true) {
            try (var finished = Files.newDirectoryStream(QUEUE, "*.result")) {
                for (Path file : finished) {
                    if (Files.getLastModifiedTime(file).toInstant().isBefore(java.time.Instant.now().minusSeconds(300))) {
                        Files.deleteIfExists(file);
                    }
                }
            }
            try (var pending = Files.newDirectoryStream(QUEUE, "*.request")) {
                for (Path request : pending) {
                    if (!request.getFileName().toString().matches("[a-f0-9-]{36}\\.request")) continue;
                    String key = request.getFileName().toString().replace(".request", "");
                    Path work = Files.createTempDirectory("neonsplit-compile-");
                    String result;
                    try {
                        result = compile(request, work);
                    } catch (Exception failure) {
                        result = "UNVERIFIED\nLa vérification isolée n’a pas abouti.";
                    }
                    try {
                        Path response = QUEUE.resolve(key + ".writing");
                        Files.writeString(response, result);
                        Files.move(response, QUEUE.resolve(key + ".result"), StandardCopyOption.ATOMIC_MOVE,
                                StandardCopyOption.REPLACE_EXISTING);
                        Files.deleteIfExists(request);
                    } finally {
                        try (var contents = Files.walk(work)) {
                            for (Path path : contents.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
                        }
                    }
                }
            }
            Thread.sleep(200);
        }
    }

    private static String compile(Path request, Path work) throws Exception {
        List<String> command = new ArrayList<>(List.of("javac", "-J-Xmx220m", "-encoding", "UTF-8", "--release", "25",
                "-proc:none", "-implicit:none", "-Xmaxerrs", "12", "-classpath", "/opt/check/libs/*", "-d", work.resolve("classes").toString()));
        Files.createDirectories(work.resolve("classes"));
        long bytes = 0;
        int files = 0;
        try (ZipInputStream zip = new ZipInputStream(Files.newInputStream(request))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                String name = entry.getName();
                if (!name.endsWith(".java") || name.contains("\\") || name.contains(":") || name.startsWith("/")
                        || Arrays.asList(name.split("/")).contains("..") || ++files > 2200) return "UNVERIFIED\nSources invalides.";
                Path root = work.resolve("src");
                Path output = root.resolve(name).normalize();
                if (!output.startsWith(root)) return "UNVERIFIED\nChemin invalide.";
                Files.createDirectories(output.getParent());
                try (var stream = Files.newOutputStream(output, StandardOpenOption.CREATE_NEW)) {
                    byte[] block = new byte[8192];
                    int count;
                    while ((count = zip.read(block)) != -1) {
                        bytes += count;
                        if (bytes > 10L * 1024 * 1024) return "UNVERIFIED\nLimite de sources dépassée.";
                        stream.write(block, 0, count);
                    }
                }
                command.add(output.toString());
            }
        }
        Path log = work.resolve("diagnostics.txt");
        Process process = new ProcessBuilder(command).directory(work.toFile()).redirectErrorStream(true).redirectOutput(log.toFile()).start();
        if (!process.waitFor(28, TimeUnit.SECONDS)) {
            process.destroyForcibly().waitFor();
            return "UNVERIFIED\nTemps de compilation dépassé.";
        }
        String detail;
        try (var stream = Files.newInputStream(log)) {
            detail = new String(stream.readNBytes(6000), StandardCharsets.UTF_8).replace(work + "/src/", "");
        }
        return process.exitValue() == 0 ? "COMPILES\nSources compilées avec javac 25 et le classpath préchargé."
                : "DOES_NOT_COMPILE\n" + detail;
    }
}
