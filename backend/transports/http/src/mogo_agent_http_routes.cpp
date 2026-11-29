#include "mogo/http/mogo_agent_http_routes.hpp"

#include "mogo/contracts/mogo_agent_json.hpp"
#include "mogo/core_shared/error.hpp"

namespace mogo::http {
namespace {

using Json = hv::Json;
using core_shared::ApplicationError;

Json body(const HttpContextPtr& context) {
    const auto value = Json::parse(context->body(), nullptr, false);
    if (!value.is_object()) throw ApplicationError(400, "VALIDATION_ERROR", "Expected an object");
    return value;
}

}  // namespace

void MoGoAgentHttpRoutes::registerRoutes(hv::HttpService& router) {
    router.GET("/api/agent/settings", [this](const HttpContextPtr& context) {
        context->response->SetHeader("Cache-Control", "no-store");
        try {
            return context->sendJson(
                contracts::mogo_agent::settingsJson<Json>(service_.getSettings()));
        } catch (const ApplicationError& error) {
            context->response->status_code = static_cast<http_status>(error.httpStatus());
            return context->sendJson(Json{{"code", error.code()}});
        } catch (const std::exception&) {
            context->response->status_code = HTTP_STATUS_INTERNAL_SERVER_ERROR;
            return context->sendJson(Json{{"code", "INTERNAL_ERROR"}});
        }
    });
    router.PUT("/api/agent/settings", [this](const HttpContextPtr& context) {
        context->response->SetHeader("Cache-Control", "no-store");
        try {
            return context->sendJson(contracts::mogo_agent::settingsJson<Json>(
                service_.saveSettings(contracts::mogo_agent::settingsRequest(body(context)))));
        } catch (const ApplicationError& error) {
            context->response->status_code = static_cast<http_status>(error.httpStatus());
            return context->sendJson(Json{{"code", error.code()}});
        } catch (const std::exception&) {
            context->response->status_code = HTTP_STATUS_INTERNAL_SERVER_ERROR;
            return context->sendJson(Json{{"code", "INTERNAL_ERROR"}});
        }
    });
    router.POST("/api/agent/responses", [this](const HttpContextPtr& context) {
        context->response->SetHeader("Cache-Control", "no-store");
        try {
            return context->sendJson(contracts::mogo_agent::responseJson<Json>(
                service_.createResponse(contracts::mogo_agent::responseInput(body(context)))));
        } catch (const ApplicationError& error) {
            context->response->status_code = static_cast<http_status>(error.httpStatus());
            return context->sendJson(Json{{"code", error.code()}});
        } catch (const std::exception&) {
            context->response->status_code = HTTP_STATUS_INTERNAL_SERVER_ERROR;
            return context->sendJson(Json{{"code", "INTERNAL_ERROR"}});
        }
    });
}

}  // namespace mogo::http
