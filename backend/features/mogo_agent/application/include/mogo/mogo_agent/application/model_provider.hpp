#pragma once

#include "mogo/mogo_agent/domain/models.hpp"

namespace mogo::mogo_agent {

class ModelProvider {
public:
    virtual ~ModelProvider() = default;
    virtual ProviderCallResult createResponse(const ResponseRequest& request) = 0;
    virtual ProviderCallResult createResponseStream(const ResponseRequest& request,
                                                    const ResponseDeltaHandler& on_delta) {
        auto result = createResponse(request);
        if (on_delta && !result.response.text.empty()) on_delta(result.response.text);
        return result;
    }
};

}  // namespace mogo::mogo_agent
