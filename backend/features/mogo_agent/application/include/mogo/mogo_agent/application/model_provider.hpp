#pragma once

#include "mogo/mogo_agent/domain/models.hpp"

namespace mogo::mogo_agent {

class ModelProvider {
public:
    virtual ~ModelProvider() = default;
    virtual ProviderCallResult createResponse(const ResponseRequest& request) = 0;
};

}  // namespace mogo::mogo_agent
