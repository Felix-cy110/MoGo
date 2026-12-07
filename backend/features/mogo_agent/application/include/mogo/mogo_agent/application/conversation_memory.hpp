#pragma once

#include "mogo/mogo_agent/application/token_estimator.hpp"

#include <cstddef>
#include <deque>
#include <string>
#include <vector>

namespace mogo::mogo_agent {

struct ConversationLimits {
    std::size_t max_completed_turns{50};
    std::size_t max_context_tokens{500'000};
};

class ConversationMemory final {
public:
    explicit ConversationMemory(TokenEstimator& token_estimator, ConversationLimits limits = {});

    void restore(std::vector<ConversationTurn> turns);
    std::vector<AgentMessage> prepare(std::string current_input);
    [[nodiscard]] std::vector<ProviderInputItem> orderedInput(
        const std::string& current_input) const;
    void record(std::string user_input, const AgentResponse& response,
                std::vector<std::string> provider_context_items_json = {});
    void clear() noexcept;
    [[nodiscard]] std::size_t completedTurns() const noexcept { return turns_.size(); }

private:
    [[nodiscard]] std::vector<AgentMessage> assemble(const std::string& current_input) const;

    TokenEstimator& token_estimator_;
    ConversationLimits limits_;
    std::deque<ConversationTurn> turns_;
};

}  // namespace mogo::mogo_agent
