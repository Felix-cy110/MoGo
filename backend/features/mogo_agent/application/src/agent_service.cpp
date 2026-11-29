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

AgentService::AgentService(ModelProvider& provider, SettingsRepository& settings_repository)
    : provider_(provider),
      settings_repository_(settings_repository),
      conversation_memory_(default_token_estimator_) {}

AgentService::AgentService(ModelProvider& provider, SettingsRepository& settings_repository,
                           TokenEstimator& token_estimator, ConversationLimits limits)
    : provider_(provider),
      settings_repository_(settings_repository),
      conversation_memory_(token_estimator, limits) {}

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

AgentRunResult AgentService::createResponse(std::string input) {
    return createResponseInternal(std::move(input), nullptr);
}

AgentRunResult AgentService::createResponseStream(std::string input,
                                                  const ResponseDeltaHandler& on_delta) {
    return createResponseInternal(std::move(input), &on_delta);
}

AgentRunResult AgentService::createResponseInternal(std::string input,
                                                    const ResponseDeltaHandler* on_delta) {
    trim(input);
    if (input.empty() || input.size() > 100'000) {
        throw core_shared::ApplicationError(400, "MOGO_AGENT_INPUT_INVALID", "Input is empty or too large");
    }
    auto settings = settings_repository_.load();
    trim(settings.api_key);
    if (settings.api_key.empty()) {
        throw core_shared::ApplicationError(400, "MOGO_AGENT_API_KEY_REQUIRED", "API key is required");
    }

    // A single lock preserves turn ordering when HTTP requests arrive concurrently.
    const std::scoped_lock lock(conversation_mutex_);
    ResponseRequest provider_request{
        .api_key = std::move(settings.api_key),
        .input = conversation_memory_.prepare(input),
    };
    auto provider_result = on_delta
        ? provider_.createResponseStream(provider_request, *on_delta)
        : provider_.createResponse(provider_request);
    conversation_memory_.record(std::move(input), provider_result.response);
    std::vector<ProviderTurn> provider_turns;
    provider_turns.push_back(std::move(provider_result.turn));
    return {
        .response = std::move(provider_result.response),
        .provider_turns = std::move(provider_turns),
    };
}

}  // namespace mogo::mogo_agent
