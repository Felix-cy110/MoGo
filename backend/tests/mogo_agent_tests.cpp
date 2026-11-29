#include "mogo/core_shared/error.hpp"
#include "mogo/mogo_agent/application/agent_service.hpp"
#include "mogo/mogo_agent/deepseek/deepseek_responses_provider.hpp"

#include <nlohmann/json.hpp>

#include <functional>
#include <iostream>
#include <stdexcept>

namespace {

using mogo::core_shared::ApplicationError;
using namespace mogo::mogo_agent;

void check(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

class FakeHttpTransport final : public HttpTransport {
public:
    HttpResponse response{.status = 200, .body = R"({"id":"response-1","output_text":"回答"})"};
    HttpRequest request;
    bool fail{};

    HttpResponse post(const HttpRequest& value) override {
        request = value;
        if (fail) throw std::runtime_error("network failed");
        return response;
    }
};

void expectError(const char* code, const std::function<void()>& action) {
    try {
        action();
    } catch (const ApplicationError& error) {
        check(error.code() == code, "Unexpected application error code");
        return;
    }
    throw std::runtime_error("Expected application error");
}

}  // namespace

int main() {
    try {
        FakeHttpTransport transport;
        DeepSeekResponsesProvider provider(transport);
        AgentService service(provider);

        const auto response = service.createResponse({.api_key = " secret-key ", .input = " 你好 "});
        check(response.id == "response-1" && response.text == "回答", "Responses output was not parsed");
        check(transport.request.url == "https://api.deepseek.com/responses", "Unexpected DeepSeek endpoint");
        check(transport.request.headers.at("Authorization") == "Bearer secret-key", "Authorization was not normalized");
        const auto request_body = nlohmann::json::parse(transport.request.body);
        check(request_body == nlohmann::json{{"model", "deepseek-flash"}, {"input", "你好"}, {"stream", false}},
              "Unexpected Responses request body");

        transport.response.body = R"({"output":[{"content":[{"type":"output_text","text":"第一段"},{"type":"ignored","text":"忽略"},{"type":"output_text","text":"第二段"}]}]})";
        check(service.createResponse({.api_key = "key", .input = "test"}).text == "第一段\n\n第二段",
              "Nested output text was not joined");

        expectError("MOGO_AGENT_API_KEY_REQUIRED", [&] { service.createResponse({.input = "test"}); });
        expectError("MOGO_AGENT_INPUT_INVALID", [&] { service.createResponse({.api_key = "key", .input = "  "}); });
        transport.response = {.status = 401, .body = R"({"error":"unauthorized"})"};
        expectError("MOGO_AGENT_REQUEST_FAILED", [&] { service.createResponse({.api_key = "key", .input = "test"}); });
        transport.response = {.status = 200, .body = R"({"output":[]})"};
        expectError("MOGO_AGENT_EMPTY_RESPONSE", [&] { service.createResponse({.api_key = "key", .input = "test"}); });
        transport.fail = true;
        expectError("MOGO_AGENT_REQUEST_FAILED", [&] { service.createResponse({.api_key = "key", .input = "test"}); });

        std::cout << "MoGo Agent tests passed\n";
        return 0;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
