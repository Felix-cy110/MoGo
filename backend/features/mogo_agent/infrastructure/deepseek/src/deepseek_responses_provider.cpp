#include "mogo/mogo_agent/deepseek/deepseek_responses_provider.hpp"
#include "mogo/mogo_agent/deepseek/sse_decoder.hpp"

#include "mogo/core_shared/error.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cctype>
#include <thread>
#include <utility>

namespace mogo::mogo_agent {
namespace {

using Json = nlohmann::json;
using OrderedJson = nlohmann::ordered_json;
using core_shared::ApplicationError;
using PerformanceClock = std::chrono::steady_clock;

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

Json inputJson(const ResponseRequest& request) {
    auto input = Json::array();
    if (!request.ordered_input.empty()) {
        for (const auto& item : request.ordered_input) {
            if (item.kind == ProviderInputItemKind::message) {
                input.push_back({{"role", roleName(item.message.role)},
                                 {"content", item.message.content}});
                continue;
            }
            const auto raw_item = Json::parse(item.raw_json, nullptr, false);
            if (!raw_item.is_object()) {
                throw ApplicationError(500, "MOGO_AGENT_TOOL_CONTEXT_INVALID",
                                       "Persisted Agent Tool context contains invalid JSON");
            }
            input.push_back(raw_item);
        }
    } else {
        for (const auto& message : request.input) {
            input.push_back({{"role", roleName(message.role)}, {"content", message.content}});
        }
    }
    for (const auto& item_json : request.continuation_items_json) {
        const auto item = Json::parse(item_json, nullptr, false);
        if (!item.is_object()) {
            throw ApplicationError(500, "MOGO_AGENT_TOOL_CONTEXT_INVALID",
                                   "Agent Tool context contains invalid JSON");
        }
        input.push_back(item);
    }
    return input;
}

Json toolsJson(const std::vector<ToolDefinition>& tools) {
    auto result = Json::array();
    for (const auto& tool : tools) {
        const auto parameters = Json::parse(tool.input_schema_json, nullptr, false);
        if (!parameters.is_object()) {
            throw ApplicationError(500, "MOGO_AGENT_TOOL_DEFINITION_INVALID",
                                   "Agent Tool definition contains invalid JSON Schema");
        }
        result.push_back({
            {"type", "function"},
            {"name", tool.provider_name},
            {"description", tool.description},
            {"parameters", parameters},
            {"strict", true},
        });
    }
    return result;
}

HttpRequest makeRequest(const ResponseRequest& request, const DeepSeekSettings& settings,
                        bool stream) {
    OrderedJson body;
    if (!request.instructions.empty()) body["instructions"] = request.instructions;
    body["model"] = settings.model;
    body["input"] = inputJson(request);
    if (!request.tools.empty()) {
        body["tools"] = toolsJson(request.tools);
        body["parallel_tool_calls"] = false;
    }
    body["stream"] = stream;
    return {
        .url = settings.endpoint,
        .headers = {
            {"Authorization", "Bearer " + request.api_key},
            {"Content-Type", "application/json"},
            {"Accept", stream ? "text/event-stream" : "application/json"},
        },
        .body = body.dump(),
        .timeout_seconds = settings.timeout_seconds,
    };
}

std::vector<std::string> outputItems(const Json& body) {
    std::vector<std::string> result;
    if (!body.contains("output") || !body.at("output").is_array()) return result;
    for (const auto& item : body.at("output")) {
        if (item.is_object()) result.push_back(item.dump());
    }
    return result;
}

std::vector<ToolCall> toolCalls(const Json& body) {
    std::vector<ToolCall> result;
    if (!body.contains("output") || !body.at("output").is_array()) return result;
    for (const auto& item : body.at("output")) {
        if (!item.is_object() || item.value("type", "") != "function_call" ||
            !item.contains("call_id") || !item.at("call_id").is_string() ||
            !item.contains("name") || !item.at("name").is_string() ||
            !item.contains("arguments")) {
            continue;
        }
        const auto& arguments = item.at("arguments");
        const auto arguments_json = arguments.is_string() ? arguments.get<std::string>()
                                                          : arguments.dump();
        result.push_back({
            .call_id = item.at("call_id").get<std::string>(),
            .provider_name = item.at("name").get<std::string>(),
            .arguments_json = arguments_json,
        });
    }
    return result;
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

ProviderTimeCost timeCostBetween(
    PerformanceClock::time_point started_at,
    PerformanceClock::time_point first_output_at,
    PerformanceClock::time_point last_output_at) {
    const auto elapsed = [started_at](PerformanceClock::time_point observed_at) {
        return std::chrono::duration_cast<std::chrono::milliseconds>(observed_at - started_at)
            .count();
    };
    return {
        .ttft_ms = elapsed(first_output_at),
        .ttlt_ms = elapsed(last_output_at),
    };
}

std::optional<ProviderKvCache> kvCacheFromUsage(const Json& response) {
    if (!response.contains("usage") || !response.at("usage").is_object()) return std::nullopt;
    const auto& usage = response.at("usage");
    if (!usage.contains("input_tokens") || !usage.at("input_tokens").is_number_integer() ||
        !usage.contains("input_tokens_details") ||
        !usage.at("input_tokens_details").is_object()) {
        return std::nullopt;
    }
    const auto& details = usage.at("input_tokens_details");
    if (!details.contains("cached_tokens") ||
        !details.at("cached_tokens").is_number_integer()) {
        return std::nullopt;
    }

    const auto input_tokens = usage.at("input_tokens").get<double>();
    const auto cached_tokens = details.at("cached_tokens").get<double>();
    if (!std::isfinite(input_tokens) || !std::isfinite(cached_tokens) || input_tokens <= 0.0 ||
        cached_tokens < 0.0 || cached_tokens > input_tokens) {
        return std::nullopt;
    }
    return ProviderKvCache{.cache_hit_rate = cached_tokens / input_tokens};
}

ProviderPerformance providerPerformance(
    PerformanceClock::time_point started_at,
    PerformanceClock::time_point first_output_at,
    PerformanceClock::time_point last_output_at,
    const Json& response) {
    return {
        .time_cost = timeCostBetween(started_at, first_output_at, last_output_at),
        .kv_cache = kvCacheFromUsage(response),
    };
}

}  // namespace

DeepSeekResponsesProvider::DeepSeekResponsesProvider(HttpTransport& transport, DeepSeekSettings settings)
    : transport_(transport), settings_(std::move(settings)) {}

ProviderCallResult DeepSeekResponsesProvider::createResponse(const ResponseRequest& request) {
    const auto http_request = makeRequest(request, settings_, false);
    const auto started_at = PerformanceClock::now();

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
    const auto calls = toolCalls(body);
    if (text.empty() && calls.empty()) {
        throw ApplicationError(502, "MOGO_AGENT_EMPTY_RESPONSE",
                               "DeepSeek returned neither output text nor Tool calls");
    }
    const auto response_observed_at = PerformanceClock::now();

    std::optional<std::string> id;
    if (body.contains("id") && body.at("id").is_string()) id = body.at("id").get<std::string>();
    return {
        .response = {.id = std::move(id), .text = text},
        .turn = {
            .request_json = http_request.body,
            .response_json = response.body,
            .performance = providerPerformance(
                started_at, response_observed_at, response_observed_at, body),
        },
        .output_items_json = outputItems(body),
        .tool_calls = calls,
    };
}

ProviderCallResult DeepSeekResponsesProvider::createResponseStream(
    const ResponseRequest& request, const ResponseDeltaHandler& on_delta) {
    const auto started_at = PerformanceClock::now();
    const auto max_attempts = std::max(1, settings_.max_attempts);
    for (int attempt = 0; attempt < max_attempts; ++attempt) {
        const auto http_request = makeRequest(request, settings_, true);
        std::string text;
        std::optional<std::string> id;
        std::optional<PerformanceClock::time_point> first_output_at;
        std::optional<PerformanceClock::time_point> last_output_at;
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
                if (!delta.empty()) {
                    const auto observed_at = PerformanceClock::now();
                    if (!first_output_at) first_output_at = observed_at;
                    last_output_at = observed_at;
                    if (on_delta) on_delta(delta);
                }
            }
            if (event_type == "response.completed" && body.contains("response") &&
                body.at("response").is_object()) {
                completed_response = body.at("response");
                has_completed_response = true;
                const auto completed_text = outputText(completed_response);
                if (!completed_text.empty()) {
                    const auto final_text_changed = completed_text != text;
                    text = completed_text;
                    if (!first_output_at || final_text_changed) {
                        const auto observed_at = PerformanceClock::now();
                        if (!first_output_at) first_output_at = observed_at;
                        last_output_at = observed_at;
                    }
                }
            }
        });

        HttpResponse response;
        try {
            response = transport_.postStream(http_request, [&](std::string_view chunk) {
                decoder.push(chunk);
                return has_completed_response
                    ? HttpStreamAction::complete
                    : HttpStreamAction::keep_reading;
            });
            if (!has_completed_response) decoder.finish();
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
        if (!has_completed_response) {
            throw ApplicationError(502, "MOGO_AGENT_REQUEST_FAILED",
                                   "DeepSeek returned no completed streaming response");
        }
        const auto calls = toolCalls(completed_response);
        if (text.empty() && calls.empty()) {
            throw ApplicationError(502, "MOGO_AGENT_EMPTY_RESPONSE",
                                   "DeepSeek returned neither output text nor Tool calls");
        }
        const auto fallback_observed_at = PerformanceClock::now();
        const auto first_observed_at = first_output_at.value_or(fallback_observed_at);
        const auto last_observed_at = last_output_at.value_or(first_observed_at);

        return {
            .response = {.id = std::move(id), .text = std::move(text)},
            .turn = {
                .request_json = http_request.body,
                .response_json = completed_response.dump(),
                .performance = providerPerformance(
                    started_at, first_observed_at, last_observed_at, completed_response),
            },
            .output_items_json = outputItems(completed_response),
            .tool_calls = std::move(calls),
        };
    }
    throw ApplicationError(502, "MOGO_AGENT_REQUEST_FAILED", "DeepSeek request failed");
}

}  // namespace mogo::mogo_agent
