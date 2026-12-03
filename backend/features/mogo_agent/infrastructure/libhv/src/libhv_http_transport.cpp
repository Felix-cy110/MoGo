#include "mogo/mogo_agent/libhv/libhv_http_transport.hpp"

#include "hv/HttpClient.h"

#include <algorithm>
#include <chrono>
#include <condition_variable>
#include <exception>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <string_view>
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
    std::string streamed_body;
    std::exception_ptr callback_error;
    bool done{};
    bool consumer_complete{};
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
    return postStream(request, {});
}

HttpResponse LibhvHttpTransport::postStream(const HttpRequest& request,
                                            const HttpBodyChunkHandler& on_body) {
    if (request.url != "https://api.deepseek.com/responses") {
        throw std::runtime_error("Network destination is not allowed");
    }

    // Keep active Provider calls ordered; completed HTTP tails may still drain in libhv.
    const std::scoped_lock request_lock(impl_->request_mutex);
    auto upstream = std::make_shared<::HttpRequest>();
    upstream->method = HTTP_POST;
    upstream->url = request.url;
    upstream->body = request.body;
    upstream->timeout = request.timeout_seconds;
    upstream->connect_timeout = std::min(request.timeout_seconds, 15);
    for (const auto& [name, value] : request.headers) upstream->headers[name] = value;

    auto state = std::make_shared<AsyncRequestState>();
    if (on_body) {
        upstream->http_cb = [state, on_body](HttpMessage* message,
                                             http_parser_state parser_state,
                                             const char* data, size_t size) {
            if (parser_state == HP_HEADERS_COMPLETE) {
                const std::scoped_lock lock(state->mutex);
                state->response = std::make_shared<::HttpResponse>();
                state->response->status_code = static_cast<http_status>(
                    static_cast<::HttpResponse*>(message)->status_code);
            }
            if (parser_state != HP_BODY || data == nullptr || size == 0) return;

            const auto* response = static_cast<::HttpResponse*>(message);
            const bool successful = response->status_code >= 200 && response->status_code < 300;
            {
                const std::scoped_lock lock(state->mutex);
                if (state->consumer_complete) return;
                state->streamed_body.append(data, size);
                if (!successful || state->callback_error) return;
            }

            HttpStreamAction action = HttpStreamAction::keep_reading;
            try {
                action = on_body(std::string_view(data, size));
            } catch (...) {
                const std::scoped_lock lock(state->mutex);
                state->callback_error = std::current_exception();
            }

            bool should_notify = false;
            {
                const std::scoped_lock lock(state->mutex);
                if (state->callback_error || action == HttpStreamAction::complete) {
                    state->consumer_complete = true;
                    state->done = true;
                    should_notify = true;
                }
            }
            if (!should_notify) return;

            // libhv keeps draining the HTTP response; later body callbacks skip on_body.
            state->completed.notify_one();
        };
    }
    const int dispatch_result = impl_->client.sendAsync(
        upstream, [state](const HttpResponsePtr& response) {
            {
                const std::scoped_lock lock(state->mutex);
                if (response) state->response = response;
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
        state->consumer_complete = true;
        throw std::runtime_error("Upstream request completion timed out");
    }
    if (!state->response) throw std::runtime_error("Upstream request failed");
    if (state->callback_error) std::rethrow_exception(state->callback_error);

    return {
        .status = static_cast<int>(state->response->status_code),
        .body = on_body ? std::move(state->streamed_body) : std::move(state->response->body),
    };
}

}  // namespace mogo::mogo_agent
