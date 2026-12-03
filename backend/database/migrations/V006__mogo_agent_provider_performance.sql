ALTER TABLE mogo_agent_provider_turn_logs
ADD COLUMN ttft_ms INTEGER CHECK (ttft_ms IS NULL OR ttft_ms >= 0);

ALTER TABLE mogo_agent_provider_turn_logs
ADD COLUMN ttlt_ms INTEGER CHECK (ttlt_ms IS NULL OR ttlt_ms >= 0);
