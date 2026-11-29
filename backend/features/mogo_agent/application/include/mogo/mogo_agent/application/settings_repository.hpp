#pragma once

#include "mogo/mogo_agent/domain/models.hpp"

namespace mogo::mogo_agent {

class SettingsRepository {
public:
    virtual ~SettingsRepository() = default;
    [[nodiscard]] virtual AgentSettings load() = 0;
    virtual void save(const AgentSettings& settings) = 0;
};

}  // namespace mogo::mogo_agent
