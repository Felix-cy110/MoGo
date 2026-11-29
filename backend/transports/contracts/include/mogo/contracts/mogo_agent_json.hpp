#pragma once

#include "mogo/core_shared/error.hpp"
#include "mogo/mogo_agent/domain/models.hpp"

#include <string>

namespace mogo::contracts::mogo_agent {

template <typename Json>
::mogo::mogo_agent::ResponseRequest responseRequest(const Json& body) {
    if (!body.is_object() || !body.contains("apiKey") || !body.at("apiKey").is_string() ||
        !body.contains("input") || !body.at("input").is_string()) {
        throw core_shared::ApplicationError(400, "VALIDATION_ERROR", "Expected apiKey and input strings");
    }
    return {
        .api_key = body.at("apiKey").template get<std::string>(),
        .input = body.at("input").template get<std::string>(),
    };
}

template <typename Json>
Json responseJson(const ::mogo::mogo_agent::AgentResponse& response) {
    return {
        {"id", response.id ? Json(*response.id) : Json(nullptr)},
        {"text", response.text},
    };
}

}  // namespace mogo::contracts::mogo_agent
