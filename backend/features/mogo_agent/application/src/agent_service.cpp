#include "mogo/mogo_agent/application/agent_service.hpp"

#include "mogo/core_shared/error.hpp"

#include <algorithm>
#include <cctype>

namespace mogo::mogo_agent {
namespace {

void trim(std::string& value) {
    const auto visible = [](unsigned char character) { return !std::isspace(character); };
    const auto start = std::find_if(value.begin(), value.end(), visible);
    const auto end = std::find_if(value.rbegin(), value.rend(), visible).base();
    value = start < end ? std::string(start, end) : std::string{};
}

}  // namespace

AgentResponse AgentService::createResponse(ResponseRequest request) {
    trim(request.api_key);
    trim(request.input);
    if (request.api_key.empty()) {
        throw core_shared::ApplicationError(400, "MOGO_AGENT_API_KEY_REQUIRED", "API key is required");
    }
    if (request.input.empty() || request.input.size() > 100'000) {
        throw core_shared::ApplicationError(400, "MOGO_AGENT_INPUT_INVALID", "Input is empty or too large");
    }
    return provider_.createResponse(request);
}

}  // namespace mogo::mogo_agent
