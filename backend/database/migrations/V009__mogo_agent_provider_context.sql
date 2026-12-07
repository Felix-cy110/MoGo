ALTER TABLE mogo_agent_turn_logs
ADD COLUMN provider_context_json TEXT NOT NULL DEFAULT '[]';
