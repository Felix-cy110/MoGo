#include "mogo/mogo_agent/libhv/libhv_http_transport.hpp"

#include "hv/HttpClient.h"

#include <algorithm>
#include <stdexcept>
#include <utility>

namespace mogo::mogo_agent {

HttpResponse LibhvHttpTransport::post(const HttpRequest& request) {
    if (request.url != "https://api.deepseek.com/responses") {
        throw std::runtime_error("Network destination is not allowed");
    }
    hv::HttpClient client;
    hssl_ctx_opt_t ssl_options{};
    ssl_options.verify_peer = 1;
    ssl_options.endpoint = HSSL_CLIENT;
    if (client.newSslCtx(&ssl_options) != 0) throw std::runtime_error("Unable to initialize TLS");

    ::HttpRequest upstream;
    upstream.method = HTTP_POST;
    upstream.url = request.url;
    upstream.body = request.body;
    upstream.timeout = request.timeout_seconds;
    upstream.connect_timeout = std::min(request.timeout_seconds, 15);
    for (const auto& [name, value] : request.headers) upstream.headers[name] = value;

    ::HttpResponse response;
    if (client.send(&upstream, &response) != 0) throw std::runtime_error("Upstream request failed");
    return {.status = static_cast<int>(response.status_code), .body = std::move(response.body)};
}

}  // namespace mogo::mogo_agent
