#pragma once

#include "mogo/core_shared/error.hpp"
#include "mogo/mogo_agent/domain/models.hpp"

#include <string>
#include <utility>

namespace mogo::contracts::mogo_agent {

template <typename Json>
std::string responseInput(const Json& body) {
    if (!body.is_object() || !body.contains("input") || !body.at("input").is_string()) {
        throw core_shared::ApplicationError(400, "VALIDATION_ERROR", "Expected an input string");
    }
    return body.at("input").template get<std::string>();
}


template <typename Json>
::mogo::mogo_agent::InputAnswer inputAnswer(const Json& body) {
    if (!body.is_object() || !body.contains("requestId") ||
        !body.at("requestId").is_string()) {
        throw core_shared::ApplicationError(400, "VALIDATION_ERROR", "Expected a requestId string");
    }
    ::mogo::mogo_agent::InputAnswer answer{
        .request_id = body.at("requestId").template get<std::string>(),
    };
    if (body.contains("selectedOptionId") && !body.at("selectedOptionId").is_null()) {
        if (!body.at("selectedOptionId").is_string()) {
            throw core_shared::ApplicationError(400, "VALIDATION_ERROR",
                                                "Expected selectedOptionId to be a string or null");
        }
        answer.selected_option_id = body.at("selectedOptionId").template get<std::string>();
    }
    if (body.contains("customInput") && !body.at("customInput").is_null()) {
        if (!body.at("customInput").is_string()) {
            throw core_shared::ApplicationError(400, "VALIDATION_ERROR",
                                                "Expected customInput to be a string or null");
        }
        answer.custom_input = body.at("customInput").template get<std::string>();
    }
    return answer;
}

template <typename Json>
Json inputRequestJson(const ::mogo::mogo_agent::InputRequest& request) {
    auto options = Json::array();
    for (const auto& option : request.options) {
        options.push_back({{"id", option.id}, {"label", option.label}});
    }
    return {
        {"id", request.id},
        {"question", request.question},
        {"options", std::move(options)},
        {"allowCustomInput", request.allow_custom_input},
    };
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
Json providerTurnJson(const ::mogo::mogo_agent::ProviderTurn& turn) {
    Json performance = nullptr;
    if (turn.performance) {
        Json time_cost = nullptr;
        if (turn.performance->time_cost) {
            time_cost = {
                {"TTFT", turn.performance->time_cost->ttft_ms},
                {"TTLT", turn.performance->time_cost->ttlt_ms},
            };
        }
        Json kv_cache = nullptr;
        if (turn.performance->kv_cache) {
            kv_cache = {
                {"cache_hit_rate", turn.performance->kv_cache->cache_hit_rate},
            };
        }
        performance = {
            {"time_cost", std::move(time_cost)},
            {"kv_cache", std::move(kv_cache)},
        };
    }
    return {
        {"requestJson", turn.request_json},
        {"responseJson", turn.response_json},
        {"performance", std::move(performance)},
    };
}

template <typename Json>
Json responseJson(const ::mogo::mogo_agent::AgentRunResult& result) {
    auto provider_turns = Json::array();
    for (const auto& turn : result.provider_turns) {
        provider_turns.push_back(providerTurnJson<Json>(turn));
    }
    return {
        {"status", result.status == ::mogo::mogo_agent::AgentRunStatus::completed
                       ? "completed"
                       : "requires_input"},
        {"id", result.response.id ? Json(*result.response.id) : Json(nullptr)},
        {"text", result.response.text},
        {"providerTurns", std::move(provider_turns)},
        {"inputRequest", result.input_request
                             ? inputRequestJson<Json>(*result.input_request)
                             : Json(nullptr)},
    };
}

template <typename Json>
Json turnLogJson(const ::mogo::mogo_agent::AgentTurnLog& log) {
    auto provider_turns = Json::array();
    for (const auto& turn : log.provider_turns) {
        provider_turns.push_back(providerTurnJson<Json>(turn));
    }
    return {
        {"id", log.id},
        {"input", log.input},
        {"output", log.output},
        {"responseId", log.response_id ? Json(*log.response_id) : Json(nullptr)},
        {"status", log.status == ::mogo::mogo_agent::AgentTurnLogStatus::completed
                       ? "complete"
                       : "error"},
        {"errorCode", log.error_code ? Json(*log.error_code) : Json(nullptr)},
        {"createdAt", log.created_at},
        {"date", log.log_date},
        {"providerTurns", std::move(provider_turns)},
    };
}

template <typename Json>
Json turnLogsJson(const std::vector<::mogo::mogo_agent::AgentTurnLog>& logs) {
    auto result = Json::array();
    for (const auto& log : logs) result.push_back(turnLogJson<Json>(log));
    return result;
}

template <typename Json>
Json turnMessageJson(const ::mogo::mogo_agent::AgentTurnLog& turn) {
    return {
        {"id", turn.id},
        {"input", turn.input},
        {"output", turn.output},
        {"responseId", turn.response_id ? Json(*turn.response_id) : Json(nullptr)},
        {"status", turn.status == ::mogo::mogo_agent::AgentTurnLogStatus::completed
                       ? "complete"
                       : "error"},
        {"errorCode", turn.error_code ? Json(*turn.error_code) : Json(nullptr)},
        {"createdAt", turn.created_at},
        {"date", turn.log_date},
    };
}

template <typename Json>
Json turnMessagePageJson(const ::mogo::mogo_agent::AgentTurnPage& page) {
    auto items = Json::array();
    for (const auto& turn : page.turns) items.push_back(turnMessageJson<Json>(turn));
    return {
        {"items", std::move(items)},
        {"nextCursor", page.next_cursor ? Json(std::to_string(*page.next_cursor)) : Json(nullptr)},
    };
}

}  // namespace mogo::contracts::mogo_agent
