#include "mogo/mogo_agent/deepseek/deepseek_responses_provider.hpp"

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
    const HttpRequest http_request{
        .url = settings_.endpoint,
        .headers = {
            {"Authorization", "Bearer " + request.api_key},
            {"Content-Type", "application/json"},
        },
        .body = Json{{"model", settings_.model},
                     {"input", inputJson(request.input)},
                     {"stream", false}}.dump(),
        .timeout_seconds = settings_.timeout_seconds,
    };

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

}  // namespace mogo::mogo_agent
