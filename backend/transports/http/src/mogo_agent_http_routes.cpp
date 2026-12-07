#include "mogo/http/mogo_agent_http_routes.hpp"

#include "mogo/contracts/mogo_agent_json.hpp"
#include "mogo/core_shared/error.hpp"

#include <string>
#include <string_view>
#include <optional>

namespace mogo::http {
namespace {

using Json = hv::Json;
using core_shared::ApplicationError;

Json body(const HttpContextPtr& context) {
    const auto value = Json::parse(context->body(), nullptr, false);
    if (!value.is_object()) throw ApplicationError(400, "VALIDATION_ERROR", "Expected an object");
    return value;
}

Json body(const HttpRequestPtr& request) {
    const auto value = Json::parse(request->body, nullptr, false);
    if (!value.is_object()) throw ApplicationError(400, "VALIDATION_ERROR", "Expected an object");
    return value;
}

}  // namespace

void MoGoAgentHttpRoutes::registerRoutes(hv::HttpService& router) {
    router.GET("/api/agent/turns", [this](const HttpContextPtr& context) {
        context->response->SetHeader("Cache-Control", "no-store");
        try {
            const auto cursor_value = context->param("cursor");
            const auto cursor = cursor_value.empty()
                ? std::optional<std::string>{}
                : std::optional<std::string>{cursor_value};
            return context->sendJson(contracts::mogo_agent::turnMessagePageJson<Json>(
                service_.getTurnMessages(cursor)));
        } catch (const ApplicationError& error) {
            context->response->status_code = static_cast<http_status>(error.httpStatus());
            return context->sendJson(Json{{"code", error.code()}});
        } catch (const std::exception&) {
            context->response->status_code = HTTP_STATUS_INTERNAL_SERVER_ERROR;
            return context->sendJson(Json{{"code", "INTERNAL_ERROR"}});
        }
    });
    router.GET("/api/agent/logs", [this](const HttpContextPtr& context) {
        context->response->SetHeader("Cache-Control", "no-store");
        try {
            return context->sendJson(contracts::mogo_agent::turnLogsJson<Json>(
                service_.getTurnLogs(context->param("date"))));
        } catch (const ApplicationError& error) {
            context->response->status_code = static_cast<http_status>(error.httpStatus());
            return context->sendJson(Json{{"code", error.code()}});
        } catch (const std::exception&) {
            context->response->status_code = HTTP_STATUS_INTERNAL_SERVER_ERROR;
            return context->sendJson(Json{{"code", "INTERNAL_ERROR"}});
        }
    });
    router.Delete("/api/agent/context", [this](const HttpContextPtr& context) {
        context->response->SetHeader("Cache-Control", "no-store");
        try {
            service_.clearContext();
            return context->sendJson(Json{{"cleared", true}});
        } catch (const ApplicationError& error) {
            context->response->status_code = static_cast<http_status>(error.httpStatus());
            return context->sendJson(Json{{"code", error.code()}});
        } catch (const std::exception&) {
            context->response->status_code = HTTP_STATUS_INTERNAL_SERVER_ERROR;
            return context->sendJson(Json{{"code", "INTERNAL_ERROR"}});
        }
    });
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
    router.POST("/api/agent/responses/continue", [this](const HttpContextPtr& context) {
        context->response->SetHeader("Cache-Control", "no-store");
        try {
            return context->sendJson(contracts::mogo_agent::responseJson<Json>(
                service_.submitInput(contracts::mogo_agent::inputAnswer(body(context)))));
        } catch (const ApplicationError& error) {
            context->response->status_code = static_cast<http_status>(error.httpStatus());
            return context->sendJson(Json{{"code", error.code()}});
        } catch (const std::exception&) {
            context->response->status_code = HTTP_STATUS_INTERNAL_SERVER_ERROR;
            return context->sendJson(Json{{"code", "INTERNAL_ERROR"}});
        }
    });
    router.POST("/api/agent/responses/stream",
                [this](const HttpRequestPtr& request, const HttpResponseWriterPtr& writer) {
                    writer->Begin();
                    writer->WriteStatus(HTTP_STATUS_OK);
                    writer->WriteHeader("Cache-Control", "no-store");
                    writer->WriteHeader("Connection", "keep-alive");
                    writer->WriteHeader("X-Accel-Buffering", "no");
                    writer->EndHeaders("Content-Type", "text/event-stream");

                    try {
                        const auto input = contracts::mogo_agent::responseInput(body(request));
                        const auto result = service_.createResponseStream(
                            input, [writer](std::string_view delta) {
                                if (!writer->isConnected() || delta.empty()) return;
                                writer->SSEvent(Json{{"text", std::string(delta)}}.dump(), "delta");
                            });
                        if (writer->isConnected()) {
                            const auto event = result.status == mogo_agent::AgentRunStatus::completed
                                ? "complete"
                                : "input_required";
                            writer->SSEvent(
                                contracts::mogo_agent::responseJson<Json>(result).dump(), event);
                        }
                    } catch (const ApplicationError& error) {
                        if (writer->isConnected()) {
                            writer->SSEvent(Json{{"code", error.code()}}.dump(), "error");
                        }
                    } catch (const std::exception&) {
                        if (writer->isConnected()) {
                            writer->SSEvent(Json{{"code", "INTERNAL_ERROR"}}.dump(), "error");
                        }
                    }
                    writer->End();
                });
    router.POST("/api/agent/responses/continue/stream",
                [this](const HttpRequestPtr& request, const HttpResponseWriterPtr& writer) {
                    writer->Begin();
                    writer->WriteStatus(HTTP_STATUS_OK);
                    writer->WriteHeader("Cache-Control", "no-store");
                    writer->WriteHeader("Connection", "keep-alive");
                    writer->WriteHeader("X-Accel-Buffering", "no");
                    writer->EndHeaders("Content-Type", "text/event-stream");

                    try {
                        const auto answer = contracts::mogo_agent::inputAnswer(body(request));
                        const auto result = service_.submitInputStream(
                            answer, [writer](std::string_view delta) {
                                if (!writer->isConnected() || delta.empty()) return;
                                writer->SSEvent(Json{{"text", std::string(delta)}}.dump(), "delta");
                            });
                        if (writer->isConnected()) {
                            const auto event = result.status == mogo_agent::AgentRunStatus::completed
                                ? "complete"
                                : "input_required";
                            writer->SSEvent(
                                contracts::mogo_agent::responseJson<Json>(result).dump(), event);
                        }
                    } catch (const ApplicationError& error) {
                        if (writer->isConnected()) {
                            writer->SSEvent(Json{{"code", error.code()}}.dump(), "error");
                        }
                    } catch (const std::exception&) {
                        if (writer->isConnected()) {
                            writer->SSEvent(Json{{"code", "INTERNAL_ERROR"}}.dump(), "error");
                        }
                    }
                    writer->End();
                });
}

}  // namespace mogo::http
