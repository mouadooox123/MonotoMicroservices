package fr.neonsplit.analysis;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

public final class AnalysisJob {
    public enum Stage {
        QUEUED, VALIDATING, PARSING, RESOLVING, SAVING, COMPLETE, FAILED
    }

    public record Progress(int id, Stage stage, int percent, String message, boolean cacheHit) {
        public boolean terminal() {
            return stage == Stage.COMPLETE || stage == Stage.FAILED;
        }
    }

    private final UUID id = UUID.randomUUID();
    private final UUID owner;
    private final List<Progress> events = new ArrayList<>();
    private Instant finishedAt;
    private String resultKey;

    AnalysisJob(UUID owner) {
        this.owner = owner;
        publish(Stage.QUEUED, 0, "Analyse en attente.", false);
    }

    public UUID id() {
        return id;
    }

    public UUID owner() {
        return owner;
    }

    synchronized void publish(Stage stage, int percent, String message, boolean cacheHit) {
        if (!events.isEmpty() && latest().stage() == stage && latest().percent() == percent) {
            return;
        }
        Progress event = new Progress(events.size() + 1, stage, percent, message, cacheHit);
        events.add(event);
        if (event.terminal()) {
            finishedAt = Instant.now();
        }
        notifyAll();
    }

    synchronized void complete(String resultKey, boolean cacheHit) {
        this.resultKey = resultKey;
        publish(Stage.COMPLETE, 100, cacheHit ? "Résultat retrouvé dans l’historique." : "Analyse terminée.", cacheHit);
    }

    public synchronized String resultKey() {
        return resultKey;
    }

    synchronized boolean finishedBefore(Instant cutoff) {
        return finishedAt != null && finishedAt.isBefore(cutoff);
    }

    public synchronized Progress latest() {
        return events.getLast();
    }

    public synchronized List<Progress> eventsAfter(int cursor) throws InterruptedException {
        if (cursor >= events.size() && !latest().terminal()) {
            wait(10_000);
        }
        int start = Math.min(cursor, events.size());
        return List.copyOf(events.subList(start, events.size()));
    }
}
