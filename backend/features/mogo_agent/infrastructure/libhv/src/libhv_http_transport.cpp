#include "mogo/mogo_agent/libhv/libhv_http_transport.hpp"

#include "hv/HttpClient.h"

#include <algorithm>
#include <chrono>
#include <condition_variable>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <utility>

namespace mogo::mogo_agent {
namespace {

void ensureVerifiedTlsContext() {
    static hssl_ctx_opt_t ssl_options{};
    static const bool initialized = [] {
        ssl_options.verify_peer = 1;
        ssl_options.endpoint = HSSL_CLIENT;
        return hssl_ctx_init(&ssl_options) != nullptr;
    }();
    if (!initialized) throw std::runtime_error("Unable to initialize verified TLS context");
}

struct AsyncRequestState {
    std::mutex mutex;
    std::condition_variable completed;
    HttpResponsePtr response;
    bool done{};
};

}  // namespace

class LibhvHttpTransport::Impl {
public:
    Impl() { ensureVerifiedTlsContext(); }

    hv::HttpClient client;
    std::mutex request_mutex;
};

LibhvHttpTransport::LibhvHttpTransport() : impl_(std::make_unique<Impl>()) {}

LibhvHttpTransport::~LibhvHttpTransport() = default;

HttpResponse LibhvHttpTransport::post(const HttpRequest& request) {
    if (request.url != "https://api.deepseek.com/responses") {
        throw std::runtime_error("Network destination is not allowed");
    }

    // Serialize access so libhv can reuse its event-loop client and keep-alive connection safely.
    const std::scoped_lock request_lock(impl_->request_mutex);
    auto upstream = std::make_shared<::HttpRequest>();
    upstream->method = HTTP_POST;
    upstream->url = request.url;
    upstream->body = request.body;
    upstream->timeout = request.timeout_seconds;
    upstream->connect_timeout = std::min(request.timeout_seconds, 15);
    for (const auto& [name, value] : request.headers) upstream->headers[name] = value;

    auto state = std::make_shared<AsyncRequestState>();
    const int dispatch_result = impl_->client.sendAsync(
        upstream, [state](const HttpResponsePtr& response) {
            {
                const std::scoped_lock lock(state->mutex);
                state->response = response;
                state->done = true;
            }
            state->completed.notify_one();
        });
    if (dispatch_result != 0) {
        throw std::runtime_error("Unable to dispatch upstream request: " +
                                 std::to_string(dispatch_result));
    }

    std::unique_lock state_lock(state->mutex);
    const auto wait_timeout = std::chrono::seconds(request.timeout_seconds + 5);
    if (!state->completed.wait_for(state_lock, wait_timeout, [&state] { return state->done; })) {
        throw std::runtime_error("Upstream request completion timed out");
    }
    if (!state->response) throw std::runtime_error("Upstream request failed");

    return {
        .status = static_cast<int>(state->response->status_code),
        .body = std::move(state->response->body),
    };
}

}  // namespace mogo::mogo_agent
