#include "mogo/mogo_agent/deepseek/deepseek_responses_provider.hpp"

#include "mogo/core_shared/error.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cctype>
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

}  // namespace

DeepSeekResponsesProvider::DeepSeekResponsesProvider(HttpTransport& transport, DeepSeekSettings settings)
    : transport_(transport), settings_(std::move(settings)) {}

AgentResponse DeepSeekResponsesProvider::createResponse(const ResponseRequest& request) {
    HttpResponse response;
    try {
        response = transport_.post(HttpRequest{
            .url = settings_.endpoint,
            .headers = {
                {"Authorization", "Bearer " + request.api_key},
                {"Content-Type", "application/json"},
            },
            .body = Json{{"model", settings_.model},
                         {"input", inputJson(request.input)},
                         {"stream", false}}.dump(),
        });
    } catch (const ApplicationError&) {
        throw;
    } catch (const std::exception&) {
        throw ApplicationError(502, "MOGO_AGENT_REQUEST_FAILED", "DeepSeek request failed");
    }

    if (response.status < 200 || response.status >= 300) {
        throw ApplicationError(502, "MOGO_AGENT_REQUEST_FAILED", "DeepSeek rejected the request");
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
    return {.id = std::move(id), .text = text};
}

}  // namespace mogo::mogo_agent
