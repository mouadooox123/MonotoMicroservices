package fr.neonsplit.export;

import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

@Component
public class CompilerQueue {
    public record Result(String status, String detail) {}
    private final Path queue = Path.of("/queue");

    public Result compile(Map<String, String> sources) throws InterruptedException {
        if (!Files.isDirectory(queue) || !Files.isWritable(queue)) {
            return new Result("UNVERIFIED", "Le compilateur isolé est indisponible.");
        }
        String id = UUID.randomUUID().toString();
        Path pending = queue.resolve(id + ".pending");
        Path request = queue.resolve(id + ".request");
        Path response = queue.resolve(id + ".result");
        try {
            try (ZipOutputStream output = new ZipOutputStream(Files.newOutputStream(pending))) {
                for (var source : sources.entrySet()) {
                    ZipEntry entry = new ZipEntry(source.getKey());
                    entry.setTime(0);
                    output.putNextEntry(entry);
                    output.write(source.getValue().getBytes(StandardCharsets.UTF_8));
                    output.closeEntry();
                }
            }
            Files.move(pending, request, StandardCopyOption.ATOMIC_MOVE);
            Instant deadline = Instant.now().plus(Duration.ofSeconds(45));
            while (Instant.now().isBefore(deadline)) {
                if (Files.isRegularFile(response)) {
                    String contents = Files.readString(response);
                    int newline = contents.indexOf('\n');
                    String status = newline < 0 ? "UNVERIFIED" : contents.substring(0, newline);
                    String detail = newline < 0 ? "Réponse du compilateur invalide." : contents.substring(newline + 1);
                    if (!status.equals("COMPILES") && !status.equals("DOES_NOT_COMPILE") && !status.equals("UNVERIFIED")) {
                        return new Result("UNVERIFIED", "Réponse du compilateur invalide.");
                    }
                    return new Result(status, detail);
                }
                Thread.sleep(250);
            }
            return new Result("UNVERIFIED", "Le compilateur isolé n’a pas répondu dans le délai.");
        } catch (IOException error) {
            return new Result("UNVERIFIED", "La communication avec le compilateur isolé a échoué.");
        } finally {
            try {
                Files.deleteIfExists(pending);
                Files.deleteIfExists(response);
            } catch (IOException ignored) {
                // Le nettoyage des fichiers temporaires sera repris par le conteneur.
            }
        }
    }
}
