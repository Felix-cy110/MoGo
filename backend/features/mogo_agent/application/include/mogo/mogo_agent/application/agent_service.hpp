#pragma once

#include "mogo/mogo_agent/application/model_provider.hpp"
#include "mogo/mogo_agent/application/settings_repository.hpp"

namespace mogo::mogo_agent {

class AgentService final {
public:
    AgentService(ModelProvider& provider, SettingsRepository& settings_repository)
        : provider_(provider), settings_repository_(settings_repository) {}
    [[nodiscard]] AgentSettingsStatus getSettings();
    AgentSettingsStatus saveSettings(AgentSettings settings);
    AgentResponse createResponse(std::string input);

private:
    ModelProvider& provider_;
    SettingsRepository& settings_repository_;
};

}  // namespace mogo::mogo_agent
