#pragma once

#include <cstdint>
#include <functional>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace mogo::mogo_agent {

struct AgentSettings {
    std::string api_key;
};

struct AgentSettingsStatus {
    bool api_key_configured{};
};

enum class AgentMessageRole {
    user,
    assistant,
};

struct AgentMessage {
    AgentMessageRole role;
    std::string content;
};

struct ConversationTurn {
    AgentMessage user_message;
    AgentMessage assistant_message;
};

struct ResponseRequest {
    std::string api_key;
    std::string instructions;
    std::vector<AgentMessage> input;
};

struct AgentResponse {
    std::optional<std::string> id;
    std::string text;
};

struct ProviderTimeCost {
    std::int64_t ttft_ms{};
    std::int64_t ttlt_ms{};
};

struct ProviderKvCache {
    double cache_hit_rate{};
};

struct ProviderPerformance {
    std::optional<ProviderTimeCost> time_cost;
    std::optional<ProviderKvCache> kv_cache;
};

struct ProviderTurn {
    std::string request_json;
    std::string response_json;
    std::optional<ProviderPerformance> performance;
};

struct ProviderCallResult {
    AgentResponse response;
    ProviderTurn turn;
};

enum class AgentTurnLogStatus {
    completed,
    failed,
};

struct AgentTurnLogDraft {
    std::string input;
    std::string output;
    std::optional<std::string> response_id;
    AgentTurnLogStatus status{AgentTurnLogStatus::completed};
    std::optional<std::string> error_code;
    std::vector<ProviderTurn> provider_turns;
};

struct AgentTurnLog : AgentTurnLogDraft {
    std::int64_t id{};
    std::string created_at;
    std::string log_date;
};

struct AgentTurnPage {
    std::vector<AgentTurnLog> turns;
    std::optional<std::int64_t> next_cursor;
};

using ResponseDeltaHandler = std::function<void(std::string_view)>;

struct AgentRunResult {
    AgentResponse response;
    std::vector<ProviderTurn> provider_turns;
};

}  // namespace mogo::mogo_agent
