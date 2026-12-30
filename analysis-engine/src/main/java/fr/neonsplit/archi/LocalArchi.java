package fr.neonsplit.archi;

import fr.neonsplit.analysis.Workspace;
import fr.neonsplit.proposals.ProposalEngine;

public final class LocalArchi {
    private LocalArchi() {}
    public static ArchiService.Reply answer(Workspace workspace, ProposalEngine.Scenario scenario,
            ProposalEngine.Options options, String strategy, String message, String mode, String selected,
            Integer defenseIndex, boolean answering) {
        if (message == null || message.isBlank() || message.length() > 2000)
            throw new IllegalArgumentException("La question doit contenir entre 1 et 2 000 caractères.");
        if (mode == null || !java.util.Set.of("CHAT", "DEBATE", "DEFENSE").contains(mode))
            throw new IllegalArgumentException("Mode Archi inconnu.");
        if (selected != null && workspace.graph().nodes().stream().noneMatch(n -> n.id().equals(selected)))
            throw new IllegalArgumentException("Élément de graphe inconnu.");
        return new ProjectGuide(workspace, scenario, options, strategy).respond(message, mode, selected, defenseIndex, answering);
    }
}
