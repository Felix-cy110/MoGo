#include "mogo/mogo_agent/deepseek/deepseek_responses_provider.hpp"
#include "mogo/mogo_agent/deepseek/sse_decoder.hpp"

#include "mogo/core_shared/error.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <chrono>
#include <cctype>
#include <thread>
#include <utility>

namespace mogo::mogo_agent {
namespace {

using Json = nlohmann::json;
using core_shared::ApplicationError;

std::string trim(std::string value) {
    const auto visible = [](unsigned char character) { return !std::isspace(character); };
    const auto start = std::find_if(value.begin(), value.end(), visible);
    const auto end = std::find_if(value.rbegin(), value.rend(), visible).base();
    return start < end ? std::string(start, end) : std::string{};
}

std::string outputText(const Json& body) {
    if (body.contains("output_text") && body.at("output_text").is_string()) {
        return trim(body.at("output_text").get<std::string>());
    }
    std::string result;
    if (!body.contains("output") || !body.at("output").is_array()) return result;
    for (const auto& item : body.at("output")) {
        if (!item.is_object() || !item.contains("content") || !item.at("content").is_array()) continue;
        for (const auto& content : item.at("content")) {
            if (!content.is_object() || content.value("type", "") != "output_text" ||
                !content.contains("text") || !content.at("text").is_string()) continue;
            const auto text = trim(content.at("text").get<std::string>());
            if (text.empty()) continue;
            if (!result.empty()) result += "\n\n";
            result += text;
        }
    }
    return result;
}

const char* roleName(AgentMessageRole role) {
    switch (role) {
        case AgentMessageRole::user:
            return "user";
        case AgentMessageRole::assistant:
            return "assistant";
    }
    return "user";
}

Json inputJson(const std::vector<AgentMessage>& messages) {
    auto input = Json::array();
    for (const auto& message : messages) {
        input.push_back({{"role", roleName(message.role)}, {"content", message.content}});
    }
    return input;
}

HttpRequest makeRequest(const ResponseRequest& request, const DeepSeekSettings& settings,
                        bool stream) {
    return {
        .url = settings.endpoint,
        .headers = {
            {"Authorization", "Bearer " + request.api_key},
            {"Content-Type", "application/json"},
            {"Accept", stream ? "text/event-stream" : "application/json"},
        },
        .body = Json{{"model", settings.model},
                     {"input", inputJson(request.input)},
                     {"stream", stream}}.dump(),
        .timeout_seconds = settings.timeout_seconds,
    };
}

bool isRetryableStatus(int status) {
    switch (status) {
        case 408:
        case 429:
        case 500:
        case 502:
        case 503:
        case 504:
            return true;
        default:
            return false;
    }
}

ApplicationError responseError(int status) {
    switch (status) {
        case 400:
        case 413:
        case 422:
            return {400, "MOGO_AGENT_REQUEST_INVALID", "DeepSeek rejected the request format"};
        case 401:
        case 403:
            return {401, "MOGO_AGENT_AUTH_FAILED", "DeepSeek authentication failed"};
        case 402:
            return {402, "MOGO_AGENT_BALANCE_INSUFFICIENT", "DeepSeek balance is insufficient"};
        case 408:
        case 504:
            return {504, "MOGO_AGENT_REQUEST_TIMEOUT", "DeepSeek request timed out"};
        case 429:
            return {429, "MOGO_AGENT_RATE_LIMITED", "DeepSeek rate limit was reached"};
        case 500:
        case 502:
        case 503:
            return {503, "MOGO_AGENT_SERVICE_UNAVAILABLE", "DeepSeek service is unavailable"};
        default:
            return {502, "MOGO_AGENT_REQUEST_FAILED", "DeepSeek rejected the request"};
    }
}

}  // namespace

DeepSeekResponsesProvider::DeepSeekResponsesProvider(HttpTransport& transport, DeepSeekSettings settings)
    : transport_(transport), settings_(std::move(settings)) {}

ProviderCallResult DeepSeekResponsesProvider::createResponse(const ResponseRequest& request) {
    const auto http_request = makeRequest(request, settings_, false);

    HttpResponse response;
    const auto max_attempts = std::max(1, settings_.max_attempts);
    for (int attempt = 0; attempt < max_attempts; ++attempt) {
        try {
            response = transport_.post(http_request);
        } catch (const ApplicationError&) {
            throw;
        } catch (const std::exception&) {
            throw ApplicationError(502, "MOGO_AGENT_NETWORK_FAILED", "DeepSeek network request failed");
        }

        if (response.status >= 200 && response.status < 300) break;
        if (!isRetryableStatus(response.status) || attempt + 1 == max_attempts) {
            throw responseError(response.status);
        }

        // DeepSeek explicitly recommends a brief wait before retrying transient upstream failures.
        const auto delay = std::max(0, settings_.retry_delay_milliseconds) * (attempt + 1);
        if (delay > 0) std::this_thread::sleep_for(std::chrono::milliseconds(delay));
    }

    const auto body = Json::parse(response.body, nullptr, false);
    if (!body.is_object()) {
        throw ApplicationError(502, "MOGO_AGENT_REQUEST_FAILED", "DeepSeek returned invalid JSON");
    }
    const auto text = outputText(body);
    if (text.empty()) {
        throw ApplicationError(502, "MOGO_AGENT_EMPTY_RESPONSE", "DeepSeek returned no output text");
    }

    std::optional<std::string> id;
    if (body.contains("id") && body.at("id").is_string()) id = body.at("id").get<std::string>();
    return {
        .response = {.id = std::move(id), .text = text},
        .turn = {
            .request_json = http_request.body,
            .response_json = response.body,
        },
    };
}

ProviderCallResult DeepSeekResponsesProvider::createResponseStream(
    const ResponseRequest& request, const ResponseDeltaHandler& on_delta) {
    const auto max_attempts = std::max(1, settings_.max_attempts);
    for (int attempt = 0; attempt < max_attempts; ++attempt) {
        const auto http_request = makeRequest(request, settings_, true);
        std::string text;
        std::optional<std::string> id;
        Json completed_response = Json::object();
        bool has_completed_response = false;
        SseDecoder decoder([&](const SseEvent& event) {
            if (event.data == "[DONE]") return;
            const auto body = Json::parse(event.data, nullptr, false);
            if (!body.is_object()) {
                throw ApplicationError(502, "MOGO_AGENT_REQUEST_FAILED",
                                        "DeepSeek returned invalid streaming JSON");
            }
            const auto event_type = body.value("type", "");
            if (event_type == "error" || event_type == "response.failed" ||
                event_type == "response.incomplete") {
                throw ApplicationError(502, "MOGO_AGENT_REQUEST_FAILED",
                                        "DeepSeek did not complete the streaming response");
            }

            const Json* response = &body;
            if (body.contains("response") && body.at("response").is_object()) {
                response = &body.at("response");
            }
            if (response->contains("id") && response->at("id").is_string()) {
                id = response->at("id").get<std::string>();
            }

            if (event_type == "response.output_text.delta" &&
                body.contains("delta") && body.at("delta").is_string()) {
                const auto delta = body.at("delta").get<std::string>();
                text += delta;
                if (on_delta && !delta.empty()) on_delta(delta);
            }
            if (event_type == "response.completed" && body.contains("response") &&
                body.at("response").is_object()) {
                completed_response = body.at("response");
                has_completed_response = true;
                const auto completed_text = outputText(completed_response);
                if (!completed_text.empty()) text = completed_text;
            }
        });

        HttpResponse response;
        try {
            response = transport_.postStream(http_request, [&](std::string_view chunk) {
                decoder.push(chunk);
            });
            decoder.finish();
        } catch (const ApplicationError&) {
            throw;
        } catch (const std::exception&) {
            if (!text.empty() || attempt + 1 == max_attempts) {
                throw ApplicationError(502, "MOGO_AGENT_NETWORK_FAILED",
                                       "DeepSeek network request failed");
            }
            continue;
        }

        if (response.status < 200 || response.status >= 300) {
            if (!isRetryableStatus(response.status) || attempt + 1 == max_attempts) {
                throw responseError(response.status);
            }
            const auto delay = std::max(0, settings_.retry_delay_milliseconds) * (attempt + 1);
            if (delay > 0) std::this_thread::sleep_for(std::chrono::milliseconds(delay));
            continue;
        }
        if (text.empty()) {
            throw ApplicationError(502, "MOGO_AGENT_EMPTY_RESPONSE",
                                   "DeepSeek returned no output text");
        }
        if (!has_completed_response) {
            throw ApplicationError(502, "MOGO_AGENT_REQUEST_FAILED",
                                   "DeepSeek returned no completed streaming response");
        }

        return {
            .response = {.id = std::move(id), .text = std::move(text)},
            .turn = {
                .request_json = http_request.body,
                .response_json = completed_response.dump(),
            },
        };
    }
    throw ApplicationError(502, "MOGO_AGENT_REQUEST_FAILED", "DeepSeek request failed");
}

}  // namespace mogo::mogo_agent
