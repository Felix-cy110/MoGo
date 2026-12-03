CREATE TABLE IF NOT EXISTS mogo_agent_conversation_state (
    singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
    reset_after_turn_id INTEGER NOT NULL DEFAULT 0 CHECK (reset_after_turn_id >= 0)
);

INSERT OR IGNORE INTO mogo_agent_conversation_state (singleton_id, reset_after_turn_id)
VALUES (1, 0);
