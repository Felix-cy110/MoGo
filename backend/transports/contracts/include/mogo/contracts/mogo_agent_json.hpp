#pragma once

#include "mogo/core_shared/error.hpp"
#include "mogo/mogo_agent/domain/models.hpp"

#include <string>

namespace mogo::contracts::mogo_agent {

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
Json responseJson(const ::mogo::mogo_agent::AgentResponse& response) {
    return {
        {"id", response.id ? Json(*response.id) : Json(nullptr)},
        {"text", response.text},
    };
}

}  // namespace mogo::contracts::mogo_agent
