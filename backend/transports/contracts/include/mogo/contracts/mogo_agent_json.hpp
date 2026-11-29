#pragma once

#include "mogo/core_shared/error.hpp"
#include "mogo/mogo_agent/domain/models.hpp"

#include <string>
#include <utility>

namespace mogo::contracts::mogo_agent {

inline const char* messageRole(::mogo::mogo_agent::AgentMessageRole role) {
    switch (role) {
        case ::mogo::mogo_agent::AgentMessageRole::user:
            return "user";
        case ::mogo::mogo_agent::AgentMessageRole::assistant:
            return "assistant";
    }
    return "user";
}

template <typename Json>
std::string responseInput(const Json& body) {
    if (!body.is_object() || !body.contains("input") || !body.at("input").is_string()) {
        throw core_shared::ApplicationError(400, "VALIDATION_ERROR", "Expected an input string");
    }
    return body.at("input").template get<std::string>();
}

template <typename Json>
::mogo::mogo_agent::AgentSettings settingsRequest(const Json& body) {
    if (!body.is_object() || !body.contains("apiKey") || !body.at("apiKey").is_string()) {
        throw core_shared::ApplicationError(400, "VALIDATION_ERROR", "Expected an apiKey string");
    }
    return {.api_key = body.at("apiKey").template get<std::string>()};
}

template <typename Json>
Json settingsJson(const ::mogo::mogo_agent::AgentSettingsStatus& status) {
    return {{"apiKeyConfigured", status.api_key_configured}};
}

template <typename Json>
Json responseJson(const ::mogo::mogo_agent::AgentRunResult& result) {
    auto provider_input = Json::array();
    for (const auto& message : result.provider_input) {
        provider_input.push_back({
            {"role", messageRole(message.role)},
            {"content", message.content},
        });
    }
    return {
        {"id", result.response.id ? Json(*result.response.id) : Json(nullptr)},
        {"text", result.response.text},
        {"providerInput", std::move(provider_input)},
    };
}

}  // namespace mogo::contracts::mogo_agent
