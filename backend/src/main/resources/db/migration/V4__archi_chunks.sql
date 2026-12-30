CREATE TABLE archi_chunks (
    owner_id uuid NOT NULL,
    cache_key text NOT NULL,
    path text NOT NULL,
    start_line integer NOT NULL,
    end_line integer NOT NULL,
    contents text NOT NULL,
    embedding vector(1536) NOT NULL,
    PRIMARY KEY(owner_id, cache_key, path, start_line)
);
CREATE INDEX archi_chunks_scope ON archi_chunks(owner_id, cache_key);
