#pragma once

#include "mogo/mogo_agent/application/conversation_memory.hpp"
#include "mogo/mogo_agent/application/model_provider.hpp"
#include "mogo/mogo_agent/application/settings_repository.hpp"
#include "mogo/mogo_agent/application/tools/tool_runtime.hpp"
#include "mogo/mogo_agent/application/turn_log_repository.hpp"

#include <cstddef>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <vector>

namespace mogo::mogo_agent {

class AgentService final {
public:
    AgentService(ModelProvider& provider, SettingsRepository& settings_repository,
                 TurnLogRepository& turn_log_repository, std::string base_instructions = {});
    AgentService(ModelProvider& provider, SettingsRepository& settings_repository,
                 TurnLogRepository& turn_log_repository, TokenEstimator& token_estimator,
                 ConversationLimits limits = {}, std::string base_instructions = {});
    AgentService(ModelProvider& provider, SettingsRepository& settings_repository,
                 TurnLogRepository& turn_log_repository, ToolCatalog& tool_catalog,
                 std::string base_instructions = {});
    AgentService(ModelProvider& provider, SettingsRepository& settings_repository,
                 TurnLogRepository& turn_log_repository, ToolCatalog& tool_catalog,
                 TokenEstimator& token_estimator, ConversationLimits limits = {},
                 std::string base_instructions = {});

    [[nodiscard]] AgentSettingsStatus getSettings();
    AgentSettingsStatus saveSettings(AgentSettings settings);
    std::vector<AgentTurnLog> getTurnLogs(const std::string& date);
    AgentTurnPage getTurnMessages(const std::optional<std::string>& cursor);
    void clearContext();
    AgentRunResult createResponse(std::string input);
    AgentRunResult createResponseStream(std::string input, const ResponseDeltaHandler& on_delta);
    AgentRunResult submitInput(InputAnswer answer);
    AgentRunResult submitInputStream(InputAnswer answer, const ResponseDeltaHandler& on_delta);

private:
    struct PendingRun {
        std::string input;
        ResponseRequest provider_request;
        std::vector<ProviderTurn> provider_turns;
        ToolCall pending_call;
        InputRequest input_request;
        std::size_t provider_call_count{};
    };

    AgentRunResult createResponseInternal(std::string input, const ResponseDeltaHandler* on_delta);
    AgentRunResult submitInputInternal(InputAnswer answer, const ResponseDeltaHandler* on_delta);
    AgentRunResult continueRun(std::string input, ResponseRequest provider_request,
                               std::vector<ProviderTurn> provider_turns,
                               std::size_t provider_call_count,
                               const ResponseDeltaHandler* on_delta);
    AgentRunResult completeRun(std::string input, AgentResponse response,
                               std::vector<ProviderTurn> provider_turns,
                               std::vector<std::string> provider_context_items_json);

    ModelProvider& provider_;
    SettingsRepository& settings_repository_;
    TurnLogRepository& turn_log_repository_;
    std::string base_instructions_;
    ConservativeTokenEstimator default_token_estimator_;
    ConversationMemory conversation_memory_;
    std::unique_ptr<ToolRuntime> tool_runtime_;
    std::optional<PendingRun> pending_run_;
    std::mutex conversation_mutex_;
};

}  // namespace mogo::mogo_agent
