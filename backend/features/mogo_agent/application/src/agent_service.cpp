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

AgentSettingsStatus AgentService::getSettings() {
    auto settings = settings_repository_.load();
    trim(settings.api_key);
    return {.api_key_configured = !settings.api_key.empty()};
}

AgentSettingsStatus AgentService::saveSettings(AgentSettings settings) {
    trim(settings.api_key);
    if (settings.api_key.size() > 4'096) {
        throw core_shared::ApplicationError(400, "MOGO_AGENT_API_KEY_INVALID", "API key is too large");
    }
    settings_repository_.save(settings);
    return {.api_key_configured = !settings.api_key.empty()};
}

AgentResponse AgentService::createResponse(std::string input) {
    trim(input);
    auto settings = settings_repository_.load();
    trim(settings.api_key);
    if (settings.api_key.empty()) {
        throw core_shared::ApplicationError(400, "MOGO_AGENT_API_KEY_REQUIRED", "API key is required");
    }
    if (input.empty() || input.size() > 100'000) {
        throw core_shared::ApplicationError(400, "MOGO_AGENT_INPUT_INVALID", "Input is empty or too large");
    }
    return provider_.createResponse({.api_key = std::move(settings.api_key), .input = std::move(input)});
}

}  // namespace mogo::mogo_agent
