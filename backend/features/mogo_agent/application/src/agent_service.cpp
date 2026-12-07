#include "mogo/mogo_agent/application/agent_service.hpp"

#include "mogo/core_shared/error.hpp"

#include <nlohmann/json.hpp>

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

using Json = nlohmann::json;
using core_shared::ApplicationError;

constexpr std::size_t max_provider_calls_per_turn = 16;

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
        throw ApplicationError(400, "VALIDATION_ERROR", "Invalid log date");
    }
    const std::chrono::year_month_day value{
        std::chrono::year{std::stoi(match[1])},
        std::chrono::month{static_cast<unsigned>(std::stoi(match[2]))},
        std::chrono::day{static_cast<unsigned>(std::stoi(match[3]))},
    };
    if (!value.ok()) throw ApplicationError(400, "VALIDATION_ERROR", "Invalid log date");
}

std::optional<std::int64_t> parseTurnCursor(const std::optional<std::string>& cursor) {
    if (!cursor) return std::nullopt;
    std::int64_t value{};
    const std::string_view input(*cursor);
    const auto [end, error] = std::from_chars(input.data(), input.data() + input.size(), value);
    if (input.empty() || error != std::errc{} || end != input.data() + input.size() || value <= 0) {
        throw ApplicationError(400, "VALIDATION_ERROR", "Invalid turn cursor");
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

std::string functionCallOutput(const std::string& call_id, const std::string& output_json) {
    return Json{
        {"type", "function_call_output"},
        {"call_id", call_id},
        {"output", output_json},
    }.dump();
}

const ToolCall* findCall(const std::vector<ToolCall>& calls, const std::string& call_id) {
    const auto found = std::find_if(calls.begin(), calls.end(), [&](const ToolCall& call) {
        return call.call_id == call_id;
    });
    return found == calls.end() ? nullptr : &*found;
}

std::string answerOutputJson(const InputAnswer& answer, const InputRequest& request) {
    auto selected_label = std::optional<std::string>{};
    if (answer.selected_option_id) {
        const auto found = std::find_if(request.options.begin(), request.options.end(),
            [&](const InputOption& option) { return option.id == *answer.selected_option_id; });
        if (found == request.options.end()) {
            throw ApplicationError(400, "MOGO_AGENT_INPUT_ANSWER_INVALID", "Selected option does not exist");
        }
        selected_label = found->label;
    }
    auto custom_input = answer.custom_input;
    if (custom_input) trim(*custom_input);
    const auto has_custom = custom_input && !custom_input->empty();
    const auto has_option = answer.selected_option_id && !answer.selected_option_id->empty();
    if (has_option == has_custom) {
        throw ApplicationError(400, "MOGO_AGENT_INPUT_ANSWER_INVALID",
                               "Choose one option or provide custom input");
    }
    return Json{
        {"selectedOptionId", has_option ? Json(*answer.selected_option_id) : Json(nullptr)},
        {"selectedOptionLabel", selected_label ? Json(*selected_label) : Json(nullptr)},
        {"customInput", has_custom ? Json(*custom_input) : Json(nullptr)},
    }.dump();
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

AgentService::AgentService(ModelProvider& provider, SettingsRepository& settings_repository,
                           TurnLogRepository& turn_log_repository, ToolCatalog& tool_catalog,
                           std::string base_instructions)
    : provider_(provider),
      settings_repository_(settings_repository),
      turn_log_repository_(turn_log_repository),
      base_instructions_(std::move(base_instructions)),
      conversation_memory_(default_token_estimator_),
      tool_runtime_(std::make_unique<ToolRuntime>(tool_catalog)) {
    restoreConversation(conversation_memory_, turn_log_repository_,
                        ConversationLimits{}.max_completed_turns);
}

AgentService::AgentService(ModelProvider& provider, SettingsRepository& settings_repository,
                           TurnLogRepository& turn_log_repository, ToolCatalog& tool_catalog,
                           TokenEstimator& token_estimator, ConversationLimits limits,
                           std::string base_instructions)
    : provider_(provider),
      settings_repository_(settings_repository),
      turn_log_repository_(turn_log_repository),
      base_instructions_(std::move(base_instructions)),
      conversation_memory_(token_estimator, limits),
      tool_runtime_(std::make_unique<ToolRuntime>(tool_catalog)) {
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
        throw ApplicationError(400, "MOGO_AGENT_API_KEY_INVALID", "API key is too large");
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
    const std::scoped_lock lock(conversation_mutex_);
    turn_log_repository_.resetConversationContext();
    conversation_memory_.clear();
    pending_run_.reset();
    if (tool_runtime_) tool_runtime_->clear();
}

AgentRunResult AgentService::createResponse(std::string input) {
    return createResponseInternal(std::move(input), nullptr);
}

AgentRunResult AgentService::createResponseStream(std::string input,
                                                  const ResponseDeltaHandler& on_delta) {
    return createResponseInternal(std::move(input), &on_delta);
}

AgentRunResult AgentService::submitInput(InputAnswer answer) {
    return submitInputInternal(std::move(answer), nullptr);
}

AgentRunResult AgentService::submitInputStream(InputAnswer answer,
                                               const ResponseDeltaHandler& on_delta) {
    return submitInputInternal(std::move(answer), &on_delta);
}

AgentRunResult AgentService::createResponseInternal(std::string input,
                                                    const ResponseDeltaHandler* on_delta) {
    trim(input);
    if (input.empty() || input.size() > 100'000) {
        throw ApplicationError(400, "MOGO_AGENT_INPUT_INVALID", "Input is empty or too large");
    }
    AgentSettings settings;
    try {
        settings = settings_repository_.load();
        trim(settings.api_key);
    } catch (const ApplicationError& error) {
        appendFailureLog(turn_log_repository_, input, error.code());
        throw;
    } catch (...) {
        appendFailureLog(turn_log_repository_, input, "INTERNAL_ERROR");
        throw;
    }
    if (settings.api_key.empty()) {
        throw ApplicationError(400, "MOGO_AGENT_API_KEY_REQUIRED", "API key is required");
    }

    const std::scoped_lock lock(conversation_mutex_);
    if (pending_run_) {
        throw ApplicationError(409, "MOGO_AGENT_INPUT_PENDING", "The current Agent turn is waiting for user input");
    }
    ResponseRequest provider_request{
        .api_key = std::move(settings.api_key),
        .instructions = tool_runtime_ ? tool_runtime_->composeInstructions(base_instructions_)
                                      : base_instructions_,
        .input = conversation_memory_.prepare(input),
        .ordered_input = conversation_memory_.orderedInput(input),
        .tools = tool_runtime_ ? tool_runtime_->availableTools() : std::vector<ToolDefinition>{},
    };
    const auto log_input = input;
    try {
        return continueRun(std::move(input), std::move(provider_request), {}, 0, on_delta);
    } catch (const ApplicationError& error) {
        appendFailureLog(turn_log_repository_, log_input, error.code());
        throw;
    } catch (...) {
        appendFailureLog(turn_log_repository_, log_input, "INTERNAL_ERROR");
        throw;
    }
}

AgentRunResult AgentService::submitInputInternal(InputAnswer answer,
                                                 const ResponseDeltaHandler* on_delta) {
    const std::scoped_lock lock(conversation_mutex_);
    if (!pending_run_ || answer.request_id != pending_run_->input_request.id) {
        throw ApplicationError(409, "MOGO_AGENT_INPUT_REQUEST_EXPIRED",
                               "The pending input request does not exist");
    }
    auto run = *pending_run_;
    run.provider_request.continuation_items_json.push_back(functionCallOutput(
        run.pending_call.call_id, answerOutputJson(answer, run.input_request)));
    try {
        auto result = continueRun(std::move(run.input), std::move(run.provider_request),
                                  std::move(run.provider_turns), run.provider_call_count, on_delta);
        if (result.status == AgentRunStatus::completed) pending_run_.reset();
        return result;
    } catch (...) {
        // Keep the original pending request so the user can retry after transient failures.
        throw;
    }
}

AgentRunResult AgentService::continueRun(std::string input, ResponseRequest provider_request,
                                         std::vector<ProviderTurn> provider_turns,
                                         std::size_t provider_call_count,
                                         const ResponseDeltaHandler* on_delta) {
    while (true) {
        if (++provider_call_count > max_provider_calls_per_turn) {
            throw ApplicationError(502, "MOGO_AGENT_TOOL_LOOP_LIMIT",
                                   "Agent exceeded the maximum number of Provider turns");
        }
        if (tool_runtime_) {
            provider_request.instructions = tool_runtime_->composeInstructions(base_instructions_);
            provider_request.tools = tool_runtime_->availableTools();
        }
        auto provider_result = on_delta
            ? provider_.createResponseStream(provider_request, *on_delta)
            : provider_.createResponse(provider_request);
        provider_turns.push_back(std::move(provider_result.turn));

        if (provider_result.tool_calls.empty()) {
            if (provider_result.response.text.empty()) {
                throw ApplicationError(502, "MOGO_AGENT_EMPTY_RESPONSE",
                                       "Provider returned neither text nor Tool calls");
            }
            return completeRun(
                std::move(input), std::move(provider_result.response),
                std::move(provider_turns), std::move(provider_request.continuation_items_json));
        }
        if (!tool_runtime_) {
            throw ApplicationError(502, "MOGO_AGENT_TOOL_RUNTIME_UNAVAILABLE",
                                   "Provider requested a Tool but no Tool runtime is configured");
        }

        for (const auto& item_json : provider_result.output_items_json) {
            provider_request.continuation_items_json.push_back(item_json);
            const auto item = Json::parse(item_json, nullptr, false);
            if (!item.is_object() || item.value("type", "") != "function_call" ||
                !item.contains("call_id") || !item.at("call_id").is_string()) {
                continue;
            }
            const auto* call = findCall(provider_result.tool_calls,
                                        item.at("call_id").get<std::string>());
            if (!call) {
                throw ApplicationError(502, "MOGO_AGENT_TOOL_CALL_INVALID",
                                       "Provider returned an invalid Tool call");
            }
            auto execution = tool_runtime_->execute(*call);
            if (execution.input_request) {
                pending_run_ = PendingRun{
                    .input = input,
                    .provider_request = std::move(provider_request),
                    .provider_turns = provider_turns,
                    .pending_call = *call,
                    .input_request = *execution.input_request,
                    .provider_call_count = provider_call_count,
                };
                return {
                    .status = AgentRunStatus::requires_input,
                    .provider_turns = std::move(provider_turns),
                    .input_request = std::move(execution.input_request),
                };
            }
            provider_request.continuation_items_json.push_back(
                functionCallOutput(call->call_id, execution.output_json));
        }
    }
}

AgentRunResult AgentService::completeRun(
    std::string input, AgentResponse response, std::vector<ProviderTurn> provider_turns,
    std::vector<std::string> provider_context_items_json) {
    try {
        turn_log_repository_.appendAsync({
            .input = input,
            .output = response.text,
            .response_id = response.id,
            .status = AgentTurnLogStatus::completed,
            .provider_turns = provider_turns,
            .provider_context_items_json = provider_context_items_json,
        });
    } catch (...) {
        // Logging is best-effort and must not delay or fail a completed Agent turn.
    }
    conversation_memory_.record(
        std::move(input), response, std::move(provider_context_items_json));
    return {
        .status = AgentRunStatus::completed,
        .response = std::move(response),
        .provider_turns = std::move(provider_turns),
    };
}

}  // namespace mogo::mogo_agent
