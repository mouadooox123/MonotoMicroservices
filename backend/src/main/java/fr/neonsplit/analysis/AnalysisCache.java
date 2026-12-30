package fr.neonsplit.analysis;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;

import java.util.Optional;
import java.util.UUID;

@Repository
public class AnalysisCache {
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    public AnalysisCache(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public Optional<AnalysisReport> find(UUID owner, String key) {
        return jdbc.query("""
                SELECT report FROM analysis_cache
                WHERE owner_id = ? AND cache_key = ? AND expires_at > now()
                """, (row, index) -> json.readValue(row.getString("report"), AnalysisReport.class), owner, key)
                .stream().findFirst();
    }

    public Optional<Workspace> workspace(UUID owner, String key) {
        return jdbc.query("""
                SELECT workspace FROM analysis_cache
                WHERE owner_id = ? AND cache_key = ? AND workspace IS NOT NULL AND expires_at > now()
                """, (row, index) -> json.readValue(row.getString("workspace"), Workspace.class), owner, key)
                .stream().findFirst();
    }

    public void save(UUID owner, String key, Workspace workspace) {
        jdbc.update("""
                INSERT INTO analysis_cache (owner_id, cache_key, report, workspace, expires_at)
                VALUES (?, ?, CAST(? AS jsonb), CAST(? AS jsonb), now() + interval '24 hours')
                ON CONFLICT (owner_id, cache_key) DO UPDATE
                SET report = excluded.report, workspace = excluded.workspace, expires_at = excluded.expires_at
                """, owner, key, json.writeValueAsString(workspace.report()), json.writeValueAsString(workspace));
    }

    public void expire() {
        jdbc.update("""
                DELETE FROM archi_chunks c WHERE NOT EXISTS (
                  SELECT 1 FROM analysis_cache a
                  WHERE a.owner_id = c.owner_id AND a.cache_key = c.cache_key AND a.expires_at > now()
                )
                """);
        jdbc.update("DELETE FROM analysis_cache WHERE expires_at <= now()");
    }
}
