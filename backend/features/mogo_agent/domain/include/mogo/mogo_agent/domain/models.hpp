#pragma once

#include <optional>
#include <string>

namespace mogo::mogo_agent {

struct AgentSettings {
    std::string api_key;
};

struct AgentSettingsStatus {
    bool api_key_configured{};
};

struct ResponseRequest {
    std::string api_key;
    std::string input;
};

struct AgentResponse {
    std::optional<std::string> id;
    std::string text;
};

}  // namespace mogo::mogo_agent
