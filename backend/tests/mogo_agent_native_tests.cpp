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
        auto transport = std::make_unique<FakeHttpTransport>();
        auto* transport_view = transport.get();
        mogo::native::NativeCore core(directory.path, std::move(transport));

        const auto capabilities = execute(core, "capabilities").at("data").at("features");
        check(std::find(capabilities.begin(), capabilities.end(), "mogo-agent") != capabilities.end(),
              "MoGo Agent capability is missing");

        const auto response = execute(core, "agent.createResponse",
                                      {{"apiKey", " secret-key "}, {"input", " 你好 "}});
        check(response.at("ok") == true, "Native Agent request failed");
        check(response.at("data").at("id") == "response-1", "Native Agent response id mismatch");
        check(response.at("data").at("text") == "后端回答", "Native Agent response text mismatch");
        check(transport_view->request.url == "https://api.deepseek.com/responses",
              "Native Agent endpoint mismatch");
        check(transport_view->request.headers.at("Authorization") == "Bearer secret-key",
              "Native Agent authorization mismatch");
        check(Json::parse(transport_view->request.body) ==
                  Json{{"model", "deepseek-flash"}, {"input", "你好"}, {"stream", false}},
              "Native Agent request body mismatch");

        const auto invalid = execute(core, "agent.createResponse", {{"apiKey", ""}, {"input", "test"}});
        check(invalid.at("ok") == false && invalid.at("code") == "MOGO_AGENT_API_KEY_REQUIRED",
              "Native Agent validation code mismatch");

        std::cout << "MoGo Agent native contract tests passed\n";
        return 0;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
