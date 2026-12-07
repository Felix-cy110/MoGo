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
    std::vector<std::string> provider_context_items_json;
    AgentMessage assistant_message;
};

enum class ProviderInputItemKind {
    message,
    raw_json,
};

struct ProviderInputItem {
    ProviderInputItemKind kind{ProviderInputItemKind::message};
    AgentMessage message{.role = AgentMessageRole::user};
    std::string raw_json;
};

enum class ToolKind {
    native,
    regular,
};

struct ToolDefinition {
    std::string id;
    std::string provider_name;
    ToolKind kind{ToolKind::native};
    std::string description;
    std::string input_schema_json;
};

struct ToolCall {
    std::string call_id;
    std::string provider_name;
    std::string arguments_json;
};

struct ResponseRequest {
    std::string api_key;
    std::string instructions;
    std::vector<AgentMessage> input;
    std::vector<ProviderInputItem> ordered_input;
    std::vector<std::string> continuation_items_json;
    std::vector<ToolDefinition> tools;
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
    std::vector<std::string> output_items_json;
    std::vector<ToolCall> tool_calls;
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
    std::vector<std::string> provider_context_items_json;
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

struct InputOption {
    std::string id;
    std::string label;
};

struct InputRequest {
    std::string id;
    std::string question;
    std::vector<InputOption> options;
    bool allow_custom_input{true};
};

struct InputAnswer {
    std::string request_id;
    std::optional<std::string> selected_option_id;
    std::optional<std::string> custom_input;
};

using ResponseDeltaHandler = std::function<void(std::string_view)>;

enum class AgentRunStatus {
    completed,
    requires_input,
};

struct AgentRunResult {
    AgentRunStatus status{AgentRunStatus::completed};
    AgentResponse response;
    std::vector<ProviderTurn> provider_turns;
    std::optional<InputRequest> input_request;
};

}  // namespace mogo::mogo_agent
