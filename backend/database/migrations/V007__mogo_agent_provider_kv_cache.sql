ALTER TABLE mogo_agent_provider_turn_logs
ADD COLUMN cache_hit_rate REAL CHECK (
    cache_hit_rate IS NULL OR
    (cache_hit_rate >= 0.0 AND cache_hit_rate <= 1.0)
);
