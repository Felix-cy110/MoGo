#pragma once

#include "mogo/mogo_agent/deepseek/http_transport.hpp"

namespace mogo::mogo_agent {

class LibhvHttpTransport final : public HttpTransport {
public:
    HttpResponse post(const HttpRequest& request) override;
};

}  // namespace mogo::mogo_agent
