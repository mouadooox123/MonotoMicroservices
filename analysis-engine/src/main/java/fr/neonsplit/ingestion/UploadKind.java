package fr.neonsplit.ingestion;

import java.util.Locale;

public enum UploadKind {
    JAVA, ZIP;

    public static UploadKind fromName(String filename) {
        String lower = filename.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".java")) {
            return JAVA;
        }
        if (lower.endsWith(".zip")) {
            return ZIP;
        }
        throw new InvalidUploadException("Formats acceptés : .java et .zip.");
    }
}
