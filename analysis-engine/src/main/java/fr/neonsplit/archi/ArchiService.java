package fr.neonsplit.archi;

import fr.neonsplit.analysis.AnalysisReport.SourceRange;
import java.util.List;

/** Protocol records shared with the existing React interface. */
public final class ArchiService {
    private ArchiService() {}
    public record Citation(SourceRange source, String label, String excerpt) {}
    public record UiAction(String kind, String nodeId) {}
    public record Defense(int index, int total, boolean awaitingAnswer, String question) {}
    public record Reply(String text, List<Citation> citations, List<UiAction> actions, boolean provider,
                        boolean truncated, String subject, Defense defense) {}
}
