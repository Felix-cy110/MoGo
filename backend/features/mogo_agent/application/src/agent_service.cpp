#include "mogo/mogo_agent/application/agent_service.hpp"

#include "mogo/core_shared/error.hpp"

#include <algorithm>
#include <charconv>
#include <cctype>
#include <chrono>
#include <cstdint>
#include <optional>
#include <regex>
#include <string_view>
#include <utility>

namespace mogo::mogo_agent {
namespace {

void trim(std::string& value) {
    const auto visible = [](unsigned char character) { return !std::isspace(character); };
    const auto start = std::find_if(value.begin(), value.end(), visible);
    const auto end = std::find_if(value.rbegin(), value.rend(), visible).base();
    value = start < end ? std::string(start, end) : std::string{};
}

void validateLogDate(const std::string& date) {
    static const std::regex format(R"(^([0-9]{4})-([0-9]{2})-([0-9]{2})$)");
    std::smatch match;
    if (!std::regex_match(date, match, format)) {
        throw core_shared::ApplicationError(400, "VALIDATION_ERROR", "Invalid log date");
    }
    const std::chrono::year_month_day value{
        std::chrono::year{std::stoi(match[1])},
        std::chrono::month{static_cast<unsigned>(std::stoi(match[2]))},
        std::chrono::day{static_cast<unsigned>(std::stoi(match[3]))},
    };
    if (!value.ok()) {
        throw core_shared::ApplicationError(400, "VALIDATION_ERROR", "Invalid log date");
    }
}

std::optional<std::int64_t> parseTurnCursor(const std::optional<std::string>& cursor) {
    if (!cursor) return std::nullopt;
    std::int64_t value{};
    const std::string_view input(*cursor);
    const auto [end, error] = std::from_chars(input.data(), input.data() + input.size(), value);
    if (input.empty() || error != std::errc{} || end != input.data() + input.size() || value <= 0) {
        throw core_shared::ApplicationError(400, "VALIDATION_ERROR", "Invalid turn cursor");
    }
    return value;
}

void appendFailureLog(TurnLogRepository& repository, const std::string& input,
                      std::string error_code) noexcept {
    try {
        repository.appendAsync({
            .input = input,
            .status = AgentTurnLogStatus::failed,
            .error_code = std::move(error_code),
        });
    } catch (...) {
        // A logging failure must never replace the request's original error.
    }
}

void restoreConversation(ConversationMemory& memory, TurnLogRepository& repository,
                         std::size_t max_completed_turns) {
    memory.restore(repository.listRecentCompletedTurns(max_completed_turns));
}

}  // namespace

AgentService::AgentService(ModelProvider& provider, SettingsRepository& settings_repository,
                           TurnLogRepository& turn_log_repository,
                           std::string base_instructions)
    : provider_(provider),
      settings_repository_(settings_repository),
      turn_log_repository_(turn_log_repository),
      base_instructions_(std::move(base_instructions)),
      conversation_memory_(default_token_estimator_) {
    restoreConversation(conversation_memory_, turn_log_repository_,
                        ConversationLimits{}.max_completed_turns);
}

AgentService::AgentService(ModelProvider& provider, SettingsRepository& settings_repository,
                           TurnLogRepository& turn_log_repository,
                           TokenEstimator& token_estimator, ConversationLimits limits,
                           std::string base_instructions)
    : provider_(provider),
      settings_repository_(settings_repository),
      turn_log_repository_(turn_log_repository),
      base_instructions_(std::move(base_instructions)),
      conversation_memory_(token_estimator, limits) {
    restoreConversation(conversation_memory_, turn_log_repository_, limits.max_completed_turns);
}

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

std::vector<AgentTurnLog> AgentService::getTurnLogs(const std::string& date) {
    validateLogDate(date);
    return turn_log_repository_.listByDate(date);
}

AgentTurnPage AgentService::getTurnMessages(const std::optional<std::string>& cursor) {
    constexpr std::size_t page_size = 5;
    return turn_log_repository_.listPage(parseTurnCursor(cursor), page_size);
}

void AgentService::clearContext() {
    // Serialize the reset with Provider calls so the persisted boundary and in-memory state agree.
    const std::scoped_lock lock(conversation_mutex_);
    turn_log_repository_.resetConversationContext();
    conversation_memory_.clear();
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
    AgentSettings settings;
    try {
        settings = settings_repository_.load();
        trim(settings.api_key);
    } catch (const core_shared::ApplicationError& error) {
        appendFailureLog(turn_log_repository_, input, error.code());
        throw;
    } catch (...) {
        appendFailureLog(turn_log_repository_, input, "INTERNAL_ERROR");
        throw;
    }

    // Missing credentials reject submission before an Agent turn is created.
    if (settings.api_key.empty()) {
        throw core_shared::ApplicationError(
            400, "MOGO_AGENT_API_KEY_REQUIRED", "API key is required");
    }

    // A single lock preserves turn ordering when HTTP requests arrive concurrently.
    const std::scoped_lock lock(conversation_mutex_);
    ProviderCallResult provider_result;
    try {
        ResponseRequest provider_request{
            .api_key = std::move(settings.api_key),
            .instructions = base_instructions_,
            .input = conversation_memory_.prepare(input),
        };
        provider_result = on_delta
            ? provider_.createResponseStream(provider_request, *on_delta)
            : provider_.createResponse(provider_request);
    } catch (const core_shared::ApplicationError& error) {
        appendFailureLog(turn_log_repository_, input, error.code());
        throw;
    } catch (...) {
        appendFailureLog(turn_log_repository_, input, "INTERNAL_ERROR");
        throw;
    }

    try {
        turn_log_repository_.appendAsync({
            .input = input,
            .output = provider_result.response.text,
            .response_id = provider_result.response.id,
            .status = AgentTurnLogStatus::completed,
            .provider_turns = {provider_result.turn},
        });
    } catch (...) {
        // Logging is best-effort and must not delay or fail a completed Agent turn.
    }
    conversation_memory_.record(std::move(input), provider_result.response);
    std::vector<ProviderTurn> provider_turns;
    provider_turns.push_back(std::move(provider_result.turn));
    return {
        .response = std::move(provider_result.response),
        .provider_turns = std::move(provider_turns),
    };
}

}  // namespace mogo::mogo_agent
