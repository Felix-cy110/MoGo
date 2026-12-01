#pragma once

#include "mogo/mogo_agent/domain/models.hpp"

#include <string>
#include <vector>

namespace mogo::mogo_agent {

class TurnLogRepository {
public:
    virtual ~TurnLogRepository() = default;
    virtual void appendAsync(AgentTurnLogDraft draft) = 0;
    virtual std::vector<AgentTurnLog> listByDate(const std::string& date) = 0;
};

}  // namespace mogo::mogo_agent
