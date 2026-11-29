#include "mogo/native/native_core.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <chrono>
#include <filesystem>
#include <iostream>
#include <memory>
#include <stdexcept>

namespace {

using Json = nlohmann::json;
using mogo::mogo_agent::HttpRequest;
using mogo::mogo_agent::HttpResponse;
using mogo::mogo_agent::HttpTransport;

void check(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

struct TemporaryData final {
    std::filesystem::path path = std::filesystem::temp_directory_path() /
        ("mogo-agent-native-" +
         std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()));

    ~TemporaryData() {
        std::error_code error;
        std::filesystem::remove_all(path, error);
    }
};

class FakeHttpTransport final : public HttpTransport {
public:
    HttpRequest request;

    HttpResponse post(const HttpRequest& value) override {
        request = value;
        return {.status = 200, .body = R"({"id":"response-1","output_text":"后端回答"})"};
    }
};

Json execute(mogo::native::NativeCore& core, const std::string& method,
             const Json& payload = Json::object()) {
    return Json::parse(core.execute(method, payload.dump()));
}

}  // namespace

int main() {
    try {
        TemporaryData directory;
        {
            auto transport = std::make_unique<FakeHttpTransport>();
            auto* transport_view = transport.get();
            mogo::native::NativeCore core(directory.path, std::move(transport));

            const auto capabilities = execute(core, "capabilities").at("data").at("features");
            check(std::find(capabilities.begin(), capabilities.end(), "mogo-agent") != capabilities.end(),
                  "MoGo Agent capability is missing");
            check(execute(core, "agent.getSettings").at("data").at("apiKeyConfigured") == false,
                  "First-run native settings must be empty");
            check(execute(core, "agent.saveSettings", {{"apiKey", " secret-key "}})
                          .at("data").at("apiKeyConfigured") == true,
                  "Native settings save failed");

            const auto response = execute(core, "agent.createResponse", {{"input", " 你好 "}});
            check(response.at("ok") == true, "Native Agent request failed");
            check(response.at("data").at("id") == "response-1", "Native Agent response id mismatch");
            check(response.at("data").at("text") == "后端回答", "Native Agent response text mismatch");
            check(response.at("data").at("providerInput") == Json::array({
                      {{"role", "user"}, {"content", "你好"}},
                  }),
                  "Native Agent response must expose the actual Provider input");
            check(transport_view->request.headers.at("Authorization") == "Bearer secret-key",
                  "Native Agent did not use saved authorization");
            check(Json::parse(transport_view->request.body) ==
                      Json{{"model", "deepseek-flash"},
                           {"input", Json::array({
                               {{"role", "user"}, {"content", "你好"}},
                           })},
                           {"stream", false}},
                  "Native Agent request body mismatch");

            const auto second_response = execute(core, "agent.createResponse", {{"input", "再问"}});
            check(second_response.at("ok") == true, "Second native Agent request failed");
            check(second_response.at("data").at("providerInput") == Json::array({
                      {{"role", "user"}, {"content", "你好"}},
                      {{"role", "assistant"}, {"content", "后端回答"}},
                      {{"role", "user"}, {"content", "再问"}},
                  }),
                  "Second native response must expose the replayed Provider input");
            check(Json::parse(transport_view->request.body).at("input") == Json::array({
                      {{"role", "user"}, {"content", "你好"}},
                      {{"role", "assistant"}, {"content", "后端回答"}},
                      {{"role", "user"}, {"content", "再问"}},
                  }),
                  "Native Agent did not replay the previous complete turn");
        }

        auto reopened_transport = std::make_unique<FakeHttpTransport>();
        auto* reopened_transport_view = reopened_transport.get();
        mogo::native::NativeCore reopened(directory.path, std::move(reopened_transport));
        check(execute(reopened, "agent.getSettings").at("data").at("apiKeyConfigured") == true,
              "NativeCore reopening must retain the API key");
        check(execute(reopened, "agent.createResponse", {{"input", "again"}}).at("ok") == true,
              "Reopened NativeCore must use the persisted API key");
        check(Json::parse(reopened_transport_view->request.body).at("input") == Json::array({
                  {{"role", "user"}, {"content", "again"}},
              }),
              "Short-term memory must not persist across NativeCore instances");
        execute(reopened, "agent.saveSettings", {{"apiKey", ""}});
        const auto invalid = execute(reopened, "agent.createResponse", {{"input", "test"}});
        check(invalid.at("ok") == false && invalid.at("code") == "MOGO_AGENT_API_KEY_REQUIRED",
              "Cleared native API key must block requests");

        std::cout << "MoGo Agent native contract tests passed\n";
        return 0;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
