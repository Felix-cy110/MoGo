#pragma once

#include "mogo/mogo_agent/application/conversation_memory.hpp"
#include "mogo/mogo_agent/application/model_provider.hpp"
#include "mogo/mogo_agent/application/settings_repository.hpp"
#include "mogo/mogo_agent/application/turn_log_repository.hpp"

#include <mutex>
#include <optional>
#include <string>

namespace mogo::mogo_agent {

class AgentService final {
public:
    AgentService(ModelProvider& provider, SettingsRepository& settings_repository,
                 TurnLogRepository& turn_log_repository);
    AgentService(ModelProvider& provider, SettingsRepository& settings_repository,
                 TurnLogRepository& turn_log_repository, TokenEstimator& token_estimator,
                 ConversationLimits limits = {});
    [[nodiscard]] AgentSettingsStatus getSettings();
    AgentSettingsStatus saveSettings(AgentSettings settings);
    std::vector<AgentTurnLog> getTurnLogs(const std::string& date);
    AgentTurnPage getTurnMessages(const std::optional<std::string>& cursor);
    AgentRunResult createResponse(std::string input);
    AgentRunResult createResponseStream(std::string input, const ResponseDeltaHandler& on_delta);

private:
    AgentRunResult createResponseInternal(std::string input, const ResponseDeltaHandler* on_delta);

    ModelProvider& provider_;
    SettingsRepository& settings_repository_;
    TurnLogRepository& turn_log_repository_;
    ConservativeTokenEstimator default_token_estimator_;
    ConversationMemory conversation_memory_;
    std::mutex conversation_mutex_;
};

}  // namespace mogo::mogo_agent
