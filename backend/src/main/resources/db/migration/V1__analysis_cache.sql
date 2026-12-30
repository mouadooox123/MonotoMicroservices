CREATE TABLE analysis_cache (
    owner_id uuid NOT NULL,
    cache_key text NOT NULL,
    report jsonb NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (owner_id, cache_key)
);

CREATE INDEX analysis_cache_expiry ON analysis_cache (expires_at);
