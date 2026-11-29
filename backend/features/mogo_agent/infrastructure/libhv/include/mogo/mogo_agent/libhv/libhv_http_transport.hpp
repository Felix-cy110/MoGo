#pragma once

#include "mogo/mogo_agent/deepseek/http_transport.hpp"

#include <memory>

namespace mogo::mogo_agent {

class LibhvHttpTransport final : public HttpTransport {
public:
    LibhvHttpTransport();
    ~LibhvHttpTransport() override;

    LibhvHttpTransport(const LibhvHttpTransport&) = delete;
    LibhvHttpTransport& operator=(const LibhvHttpTransport&) = delete;

    HttpResponse post(const HttpRequest& request) override;

private:
    class Impl;
    std::unique_ptr<Impl> impl_;
};

}  // namespace mogo::mogo_agent
