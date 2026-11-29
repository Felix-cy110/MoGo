#pragma once

#include <map>
#include <string>

namespace mogo::mogo_agent {

struct HttpRequest {
    std::string url;
    std::map<std::string, std::string> headers;
    std::string body;
    int timeout_seconds{60};
};

struct HttpResponse {
    int status{};
    std::string body;
};

class HttpTransport {
public:
    virtual ~HttpTransport() = default;
    virtual HttpResponse post(const HttpRequest& request) = 0;
};

}  // namespace mogo::mogo_agent
