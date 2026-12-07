#pragma once

// Keep synchronized with database/migrations/V005__mogo_agent_turn_logs.sql and
// database/migrations/V006__mogo_agent_provider_performance.sql and
// database/migrations/V007__mogo_agent_provider_kv_cache.sql and
// database/migrations/V008__mogo_agent_conversation_reset.sql and
// database/migrations/V009__mogo_agent_provider_context.sql.

namespace mogo::mogo_agent {

inline constexpr auto turnLogSchema = R"SQL(
CREATE TABLE IF NOT EXISTS mogo_agent_turn_logs (
    id INTEGER PRIMARY KEY,
    input TEXT NOT NULL,
    output TEXT NOT NULL DEFAULT '',
    response_id TEXT,
    status TEXT NOT NULL CHECK (status IN ('completed', 'failed')),
    error_code TEXT,
    provider_context_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    log_date TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mogo_agent_turn_logs_date_time
ON mogo_agent_turn_logs(log_date, created_at, id);

CREATE TABLE IF NOT EXISTS mogo_agent_provider_turn_logs (
    id INTEGER PRIMARY KEY,
    agent_turn_id INTEGER NOT NULL
        REFERENCES mogo_agent_turn_logs(id) ON DELETE CASCADE,
    sequence_number INTEGER NOT NULL CHECK (sequence_number >= 0),
    request_json TEXT NOT NULL,
    response_json TEXT NOT NULL,
    ttft_ms INTEGER CHECK (ttft_ms IS NULL OR ttft_ms >= 0),
    ttlt_ms INTEGER CHECK (ttlt_ms IS NULL OR ttlt_ms >= 0),
    cache_hit_rate REAL CHECK (
        cache_hit_rate IS NULL OR
        (cache_hit_rate >= 0.0 AND cache_hit_rate <= 1.0)
    ),
    CHECK (
        (ttft_ms IS NULL AND ttlt_ms IS NULL) OR
        (ttft_ms IS NOT NULL AND ttlt_ms IS NOT NULL AND ttlt_ms >= ttft_ms)
    ),
    UNIQUE(agent_turn_id, sequence_number)
);

CREATE TABLE IF NOT EXISTS mogo_agent_conversation_state (
    singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
    reset_after_turn_id INTEGER NOT NULL DEFAULT 0 CHECK (reset_after_turn_id >= 0)
);

INSERT OR IGNORE INTO mogo_agent_conversation_state (singleton_id, reset_after_turn_id)
VALUES (1, 0);
)SQL";

inline constexpr auto addProviderTtftMigration = R"SQL(
ALTER TABLE mogo_agent_provider_turn_logs
ADD COLUMN ttft_ms INTEGER CHECK (ttft_ms IS NULL OR ttft_ms >= 0);
)SQL";

inline constexpr auto addProviderTtltMigration = R"SQL(
ALTER TABLE mogo_agent_provider_turn_logs
ADD COLUMN ttlt_ms INTEGER CHECK (ttlt_ms IS NULL OR ttlt_ms >= 0);
)SQL";

inline constexpr auto addProviderCacheHitRateMigration = R"SQL(
ALTER TABLE mogo_agent_provider_turn_logs
ADD COLUMN cache_hit_rate REAL CHECK (
    cache_hit_rate IS NULL OR
    (cache_hit_rate >= 0.0 AND cache_hit_rate <= 1.0)
);
)SQL";

inline constexpr auto addProviderContextMigration = R"SQL(
ALTER TABLE mogo_agent_turn_logs
ADD COLUMN provider_context_json TEXT NOT NULL DEFAULT '[]';
)SQL";

}  // namespace mogo::mogo_agent
