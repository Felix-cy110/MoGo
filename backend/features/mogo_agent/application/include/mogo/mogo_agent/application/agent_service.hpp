#pragma once

#include "mogo/mogo_agent/application/model_provider.hpp"

namespace mogo::mogo_agent {

class AgentService final {
public:
    explicit AgentService(ModelProvider& provider) : provider_(provider) {}
    AgentResponse createResponse(ResponseRequest request);

private:
    ModelProvider& provider_;
};

}  // namespace mogo::mogo_agent
