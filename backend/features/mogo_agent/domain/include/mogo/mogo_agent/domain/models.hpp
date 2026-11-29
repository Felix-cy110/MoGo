#pragma once

#include <optional>
#include <string>

namespace mogo::mogo_agent {

struct ResponseRequest {
    std::string api_key;
    std::string input;
};

struct AgentResponse {
    std::optional<std::string> id;
    std::string text;
};

}  // namespace mogo::mogo_agent
