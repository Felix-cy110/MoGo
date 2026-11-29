#pragma once

#include "mogo/mogo_agent/application/model_provider.hpp"
#include "mogo/mogo_agent/deepseek/http_transport.hpp"

#include <string>

namespace mogo::mogo_agent {

struct DeepSeekSettings {
    std::string endpoint{"https://api.deepseek.com/responses"};
    std::string model{"deepseek-flash"};
    int timeout_seconds{660};
    int max_attempts{3};
    int retry_delay_milliseconds{300};
};

class DeepSeekResponsesProvider final : public ModelProvider {
public:
    explicit DeepSeekResponsesProvider(HttpTransport& transport, DeepSeekSettings settings = {});
    ProviderCallResult createResponse(const ResponseRequest& request) override;
    ProviderCallResult createResponseStream(const ResponseRequest& request,
                                             const ResponseDeltaHandler& on_delta) override;

private:
    HttpTransport& transport_;
    DeepSeekSettings settings_;
};

}  // namespace mogo::mogo_agent
