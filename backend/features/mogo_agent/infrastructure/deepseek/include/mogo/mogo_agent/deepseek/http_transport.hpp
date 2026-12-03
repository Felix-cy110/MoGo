#pragma once

#include <functional>
#include <map>
#include <string>
#include <string_view>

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

enum class HttpStreamAction {
    keep_reading,
    complete,
};

using HttpBodyChunkHandler = std::function<HttpStreamAction(std::string_view)>;

class HttpTransport {
public:
    virtual ~HttpTransport() = default;
    virtual HttpResponse post(const HttpRequest& request) = 0;
    virtual HttpResponse postStream(const HttpRequest& request,
                                    const HttpBodyChunkHandler& on_body) {
        auto response = post(request);
        if (on_body && response.status >= 200 && response.status < 300) {
            (void)on_body(response.body);
        }
        return response;
    }
};

}  // namespace mogo::mogo_agent
