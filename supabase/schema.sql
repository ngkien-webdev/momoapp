-- Supabase / PostgreSQL + pgvector schema for Ghép Mảnh
-- Run this in Supabase SQL Editor to initialize the production database.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS reports (
    id BIGSERIAL PRIMARY KEY,
    created TIMESTAMPTZ DEFAULT NOW(),
    text_masked TEXT NOT NULL,
    text_normalized TEXT,
    text_hash VARCHAR(32),
    channel VARCHAR(32) NOT NULL,
    received_on TEXT,
    lost_money INTEGER,
    source_type VARCHAR(24) DEFAULT 'text',
    scam_type VARCHAR(64),
    risk_level VARCHAR(16),
    confidence DOUBLE PRECISION,
    warning_json TEXT,
    agent_trace_json TEXT,
    embedding vector(384),
    embedding_json TEXT,
    reporter_hash VARCHAR(32),
    is_demo INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS entities (
    id BIGSERIAL PRIMARY KEY,
    type VARCHAR(24) NOT NULL,
    value_norm TEXT NOT NULL,
    value_raw TEXT,
    enrichment_json TEXT,
    UNIQUE(type, value_norm)
);

CREATE TABLE IF NOT EXISTS report_entities (
    report_id BIGINT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
    entity_id BIGINT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
    confidence DOUBLE PRECISION DEFAULT 1.0,
    source_method VARCHAR(32) DEFAULT 'langgraph_agent',
    PRIMARY KEY (report_id, entity_id)
);

CREATE TABLE IF NOT EXISTS lookup_cache (
    cache_key TEXT PRIMARY KEY,
    result_json TEXT NOT NULL,
    created TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS e3_sessions (
    session_id VARCHAR(64) PRIMARY KEY,
    condition VARCHAR(24) NOT NULL,
    created TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS e3_responses (
    id BIGSERIAL PRIMARY KEY,
    created TIMESTAMPTZ DEFAULT NOW(),
    session_id VARCHAR(64) NOT NULL,
    condition VARCHAR(24) NOT NULL,
    scenario_id VARCHAR(32) NOT NULL,
    decision VARCHAR(16) NOT NULL,
    reaction_ms INTEGER NOT NULL,
    confidence_rating INTEGER
);

CREATE INDEX IF NOT EXISTS idx_reports_hash ON reports(text_hash);
CREATE INDEX IF NOT EXISTS idx_entities_type_val ON entities(type, value_norm);
CREATE INDEX IF NOT EXISTS idx_re_entity ON report_entities(entity_id);
CREATE INDEX IF NOT EXISTS idx_reports_embedding ON reports USING ivfflat (embedding vector_cosine_ops) WITH (lists = 20);
