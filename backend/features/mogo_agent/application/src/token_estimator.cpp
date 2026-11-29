#include "mogo/mogo_agent/application/token_estimator.hpp"

#include <limits>

namespace mogo::mogo_agent {
namespace {

void addSaturated(std::size_t& total, std::size_t value) {
    const auto maximum = std::numeric_limits<std::size_t>::max();
    total = value > maximum - total ? maximum : total + value;
}

}  // namespace

std::size_t ConservativeTokenEstimator::estimate(std::span<const AgentMessage> messages) const {
    std::size_t total = 16;
    for (const auto& message : messages) {
        addSaturated(total, 8);
        // One UTF-8 byte per token intentionally overestimates until a model tokenizer is available.
        addSaturated(total, message.content.size());
    }
    return total;
}

}  // namespace mogo::mogo_agent
