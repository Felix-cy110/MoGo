#pragma once

#include "mogo/mogo_agent/domain/models.hpp"

#include <cstddef>
#include <span>

namespace mogo::mogo_agent {

class TokenEstimator {
public:
    virtual ~TokenEstimator() = default;
    [[nodiscard]] virtual std::size_t estimate(std::span<const AgentMessage> messages) const = 0;
};

class ConservativeTokenEstimator final : public TokenEstimator {
public:
    [[nodiscard]] std::size_t estimate(std::span<const AgentMessage> messages) const override;
};

}  // namespace mogo::mogo_agent
