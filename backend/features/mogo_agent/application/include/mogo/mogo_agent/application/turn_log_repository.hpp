#pragma once

#include "mogo/mogo_agent/domain/models.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <vector>

namespace mogo::mogo_agent {

class TurnLogRepository {
public:
    virtual ~TurnLogRepository() = default;
    virtual void appendAsync(AgentTurnLogDraft draft) = 0;
    virtual void resetConversationContext() = 0;
    virtual std::vector<ConversationTurn> listRecentCompletedTurns(std::size_t limit) = 0;
    virtual std::vector<AgentTurnLog> listByDate(const std::string& date) = 0;
    virtual AgentTurnPage listPage(std::optional<std::int64_t> before_id,
                                   std::size_t page_size) = 0;
};

}  // namespace mogo::mogo_agent
