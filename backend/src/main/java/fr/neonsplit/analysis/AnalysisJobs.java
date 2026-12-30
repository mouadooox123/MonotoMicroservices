package fr.neonsplit.analysis;

import fr.neonsplit.ingestion.ArchiveReader;
import fr.neonsplit.ingestion.InvalidUploadException;
import fr.neonsplit.ingestion.UploadKind;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import static fr.neonsplit.analysis.AnalysisJob.Stage.*;

@Service
public class AnalysisJobs {
    private static final Logger LOGGER = LoggerFactory.getLogger(AnalysisJobs.class);
    private static final String ANALYZER_VERSION = "workspace-v2";
    private static final int WORKERS = 2;
    private static final int QUEUED_JOBS = 4;

    private final ArchiveReader archiveReader;
    private final JavaSourceAnalyzer analyzer;
    private final AnalysisCache cache;
    private final Map<UUID, AnalysisJob> jobs = new ConcurrentHashMap<>();
    private final Semaphore capacity = new Semaphore(WORKERS + QUEUED_JOBS);
    private final ThreadPoolExecutor executor = new ThreadPoolExecutor(WORKERS, WORKERS, 0, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(WORKERS + QUEUED_JOBS), Thread.ofVirtual().name("analysis-", 0).factory());

    public AnalysisJobs(ArchiveReader archiveReader, JavaSourceAnalyzer analyzer, AnalysisCache cache) {
        this.archiveReader = archiveReader;
        this.analyzer = analyzer;
        this.cache = cache;
    }

    public AnalysisJob submit(MultipartFile file, UUID owner) throws IOException {
        String filename = baseName(file.getOriginalFilename());
        UploadKind kind = UploadKind.fromName(filename);
        if (file.isEmpty()) {
            throw new InvalidUploadException("Le fichier est vide.");
        }
        if (file.getSize() > ArchiveReader.MAX_UPLOAD_BYTES) {
            throw new InvalidUploadException("La taille maximale d’un dépôt est de 16 Mio.");
        }
        if (!capacity.tryAcquire()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "La file d’analyse est pleine. Réessayez dans un instant.");
        }
        Path temporary = null;
        AnalysisJob job = new AnalysisJob(owner);
        try {
            temporary = Files.createTempFile("neonsplit-upload-", ".bin");
            file.transferTo(temporary);
            jobs.put(job.id(), job);
            Path input = temporary;
            executor.execute(() -> analyze(job, input, kind, filename));
            return job;
        } catch (IOException | RuntimeException error) {
            jobs.remove(job.id());
            removeUpload(temporary);
            capacity.release();
            throw error;
        }
    }

    public AnalysisJob find(UUID id, UUID owner) {
        AnalysisJob job = jobs.get(id);
        if (job == null || !job.owner().equals(owner)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Cette analyse est introuvable ou a expiré.");
        }
        return job;
    }

    public AnalysisReport result(AnalysisJob job) {
        String key = job.resultKey();
        if (key == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Le rapport de cette analyse est indisponible.");
        }
        return cache.find(job.owner(), key)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Ce rapport a expiré."));
    }

    public Workspace workspace(AnalysisJob job) {
        String key = job.resultKey();
        if (key == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Attendez la fin de l’analyse.");
        }
        return cache.workspace(job.owner(), key).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Les sources de cette analyse ont expiré. Importez à nouveau le projet."));
    }

    private void analyze(AnalysisJob job, Path input, UploadKind kind, String filename) {
        try {
            job.publish(VALIDATING, 8, "Vérification du fichier et de son empreinte…", false);
            String key = cacheKey(input, kind, filename);
            if (cache.find(job.owner(), key).isPresent()) {
                job.complete(key, true);
                return;
            }
            var bundle = archiveReader.read(input, kind, filename);
            job.publish(PARSING, 18, "Lecture des déclarations Java…", false);
            Workspace result = analyzer.analyzeWorkspace(bundle, kind, percent -> {
                if (percent < 54) {
                    job.publish(PARSING, percent, "Lecture des déclarations Java…", false);
                } else {
                    job.publish(RESOLVING, percent, "Résolution des appels de méthode…", false);
                }
            });
            job.publish(SAVING, 97, "Enregistrement du rapport…", false);
            cache.save(job.owner(), key, result);
            job.complete(key, false);
        } catch (InvalidUploadException invalid) {
            job.publish(FAILED, job.latest().percent(), invalid.getMessage(), false);
        } catch (StackOverflowError tooDeep) {
            job.publish(FAILED, job.latest().percent(), "La structure du code dépasse la profondeur prise en charge.", false);
        } catch (Exception error) {
            LOGGER.error("Analysis {} failed ({})", job.id(), error.getClass().getSimpleName());
            job.publish(FAILED, job.latest().percent(), "L’analyse a échoué. Vous pouvez réessayer.", false);
        } finally {
            removeUpload(input);
            capacity.release();
        }
    }

    private static String cacheKey(Path input, UploadKind kind, String filename) throws IOException {
        MessageDigest digest;
        try {
            digest = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
        String sourceName = kind == UploadKind.JAVA ? filename : "";
        digest.update((ANALYZER_VERSION + "\0" + kind + "\0" + sourceName + "\0").getBytes(StandardCharsets.UTF_8));
        try (DigestInputStream stream = new DigestInputStream(Files.newInputStream(input), digest)) {
            stream.transferTo(OutputStream.nullOutputStream());
        }
        return HexFormat.of().formatHex(digest.digest());
    }

    private static String baseName(String original) {
        String path = original == null ? "" : original.replace('\\', '/');
        String filename = path.substring(path.lastIndexOf('/') + 1);
        if (filename.isBlank() || filename.length() > 255 || filename.contains(":")
                || filename.codePoints().anyMatch(Character::isISOControl)) {
            throw new InvalidUploadException("Le nom du fichier est invalide.");
        }
        return filename;
    }

    private void removeUpload(Path file) {
        if (file != null) {
            try {
                Files.deleteIfExists(file);
            } catch (IOException error) {
                LOGGER.warn("Could not remove temporary analysis input");
            }
        }
    }

    @Scheduled(fixedDelay = 600_000)
    void expire() {
        Instant cutoff = Instant.now().minus(Duration.ofHours(1));
        jobs.values().removeIf(job -> job.finishedBefore(cutoff));
        cache.expire();
    }

    @PreDestroy
    void shutdown() {
        executor.close();
    }
}
