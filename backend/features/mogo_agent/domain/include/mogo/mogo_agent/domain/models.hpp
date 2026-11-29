#pragma once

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
    std::vector<AgentMessage> input;
};

struct AgentResponse {
    std::optional<std::string> id;
    std::string text;
};

struct ProviderTurn {
    std::string request_json;
    std::string response_json;
};

struct ProviderCallResult {
    AgentResponse response;
    ProviderTurn turn;
};

using ResponseDeltaHandler = std::function<void(std::string_view)>;

struct AgentRunResult {
    AgentResponse response;
    std::vector<ProviderTurn> provider_turns;
};

}  // namespace mogo::mogo_agent
