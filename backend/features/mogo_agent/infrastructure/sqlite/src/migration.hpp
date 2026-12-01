#pragma once

namespace mogo::mogo_agent {

inline constexpr auto turnLogSchema = R"SQL(
CREATE TABLE IF NOT EXISTS mogo_agent_turn_logs (
    id INTEGER PRIMARY KEY,
    input TEXT NOT NULL,
    output TEXT NOT NULL DEFAULT '',
    response_id TEXT,
    status TEXT NOT NULL CHECK (status IN ('completed', 'failed')),
    error_code TEXT,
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
    UNIQUE(agent_turn_id, sequence_number)
);
)SQL";

}  // namespace mogo::mogo_agent
