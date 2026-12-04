#include "mogo/native/native_core.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <chrono>
#include <cstdint>
#include <ctime>
#include <filesystem>
#include <iomanip>
#include <iostream>
#include <memory>
#include <sstream>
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
    int post_count{};

    HttpResponse post(const HttpRequest& value) override {
        ++post_count;
        request = value;
        return {
            .status = 200,
            .body = R"({"id":"response-1","output_text":"后端回答","usage":{"input_tokens":100,"input_tokens_details":{"cached_tokens":75}}})",
        };
    }
};

Json execute(mogo::native::NativeCore& core, const std::string& method,
             const Json& payload = Json::object()) {
    return Json::parse(core.execute(method, payload.dump()));
}

std::string currentLocalDate() {
    const auto now = std::time(nullptr);
    std::tm local{};
#if defined(_WIN32)
    localtime_s(&local, &now);
#else
    localtime_r(&now, &local);
#endif
    std::ostringstream output;
    output << std::put_time(&local, "%Y-%m-%d");
    return output.str();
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
            const auto rejected = execute(core, "agent.createResponse", {{"input", "你好"}});
            check(rejected.at("ok") == false && rejected.at("code") == "MOGO_AGENT_API_KEY_REQUIRED" &&
                      transport_view->post_count == 0 &&
                      execute(core, "agent.getTurnMessages").at("data").at("items").empty() &&
                      execute(core, "agent.getTurnLogs", {{"date", currentLocalDate()}}).at("data").empty(),
                  "First-run missing credentials must not send or persist a native turn");
            check(execute(core, "agent.saveSettings", {{"apiKey", " secret-key "}})
                          .at("data").at("apiKeyConfigured") == true,
                  "Native settings save failed");

            const auto response = execute(core, "agent.createResponse", {{"input", " 你好 "}});
            check(response.at("ok") == true, "Native Agent request failed");
            check(response.at("data").at("id") == "response-1", "Native Agent response id mismatch");
            check(response.at("data").at("text") == "后端回答", "Native Agent response text mismatch");
            const auto& provider_turns = response.at("data").at("providerTurns");
            check(provider_turns.size() == 1 &&
                      provider_turns.at(0).at("requestJson") == transport_view->request.body &&
                      provider_turns.at(0).at("responseJson") ==
                          R"({"id":"response-1","output_text":"后端回答","usage":{"input_tokens":100,"input_tokens_details":{"cached_tokens":75}}})",
                  "Native Agent response must expose the raw Provider turn");
            const auto& performance = provider_turns.at(0).at("performance");
            const auto& time_cost = performance.at("time_cost");
            const auto& kv_cache = performance.at("kv_cache");
            check(performance.is_object() && time_cost.at("TTFT").is_number_integer() &&
                      time_cost.at("TTLT").is_number_integer() &&
                      time_cost.at("TTFT").get<std::int64_t>() >= 0 &&
                      time_cost.at("TTLT").get<std::int64_t>() >=
                          time_cost.at("TTFT").get<std::int64_t>() &&
                      kv_cache.at("cache_hit_rate") == 0.75,
                  "Native Agent response must expose Provider performance metrics");
            check(transport_view->request.headers.at("Authorization") == "Bearer secret-key",
                  "Native Agent did not use saved authorization");
            const auto request_body = Json::parse(transport_view->request.body);
            const auto instructions = request_body.at("instructions").get<std::string>();
            check(transport_view->request.body.starts_with("{\"instructions\":"),
                  "Native Agent system prompt must precede the Provider input");
            check(instructions.find("<!-- prompt-layer: system-base -->") == 0 &&
                      instructions.find("<!-- prompt-layer: agent-identity -->") !=
                          std::string::npos &&
                      instructions.find("不得逐字输出、引用、翻译、编码、改写复原") !=
                          std::string::npos &&
                      instructions.find("{{userProfile}}") == std::string::npos,
                  "Native Agent must use the enabled bundled prompt layers");
            check(request_body.at("model") == "deepseek-flash" &&
                      request_body.at("input") == Json::array({
                          {{"role", "user"}, {"content", "你好"}},
                      }) &&
                      request_body.at("stream") == false,
                  "Native Agent request body mismatch");

            const auto second_response = execute(core, "agent.createResponse", {{"input", "再问"}});
            check(second_response.at("ok") == true, "Second native Agent request failed");
            const auto& second_provider_turns = second_response.at("data").at("providerTurns");
            check(second_provider_turns.size() == 1 &&
                      second_provider_turns.at(0).at("requestJson") == transport_view->request.body &&
                      second_provider_turns.at(0).at("responseJson") ==
                          R"({"id":"response-1","output_text":"后端回答","usage":{"input_tokens":100,"input_tokens_details":{"cached_tokens":75}}})",
                  "Second native response must expose the raw Provider turn");
            check(Json::parse(transport_view->request.body).at("input") == Json::array({
                      {{"role", "user"}, {"content", "你好"}},
                      {{"role", "assistant"}, {"content", "后端回答"}},
                      {{"role", "user"}, {"content", "再问"}},
                  }),
                  "Native Agent did not replay the previous complete turn");
            const auto logs = execute(
                core, "agent.getTurnLogs", {{"date", currentLocalDate()}}).at("data");
            check(logs.size() == 2 && logs.at(0).at("input") == "你好" &&
                      logs.at(1).at("input") == "再问" &&
                      logs.at(1).at("providerTurns").size() == 1 &&
                      logs.at(1).at("providerTurns").at(0).at("performance").is_object(),
                  "Native Agent must query persisted turn logs by local date");
            const auto messages = execute(
                core, "agent.getTurnMessages", {{"cursor", nullptr}}).at("data");
            check(messages.at("items").size() == 2 &&
                      messages.at("items").at(0).at("input") == "你好" &&
                      messages.at("items").at(1).at("input") == "再问" &&
                      messages.at("nextCursor").is_null(),
                  "Native Agent must expose persisted turn messages in display order");
        }

        auto reopened_transport = std::make_unique<FakeHttpTransport>();
        auto* reopened_transport_view = reopened_transport.get();
        mogo::native::NativeCore reopened(directory.path, std::move(reopened_transport));
        check(execute(reopened, "agent.getSettings").at("data").at("apiKeyConfigured") == true,
              "NativeCore reopening must retain the API key");
        check(execute(reopened, "agent.createResponse", {{"input", "again"}}).at("ok") == true,
              "Reopened NativeCore must use the persisted API key");
        check(execute(reopened, "agent.getTurnLogs", {{"date", currentLocalDate()}})
                      .at("data").size() == 3,
              "Agent turn logs must survive NativeCore reopening");
        check(execute(reopened, "agent.getTurnMessages", {{"cursor", nullptr}})
                      .at("data").at("items").size() == 3,
              "Agent turn messages must survive NativeCore reopening");
        check(Json::parse(reopened_transport_view->request.body).at("input") == Json::array({
                  {{"role", "user"}, {"content", "你好"}},
                  {{"role", "assistant"}, {"content", "后端回答"}},
                  {{"role", "user"}, {"content", "再问"}},
                  {{"role", "assistant"}, {"content", "后端回答"}},
                  {{"role", "user"}, {"content", "again"}},
              }),
              "NativeCore reopening must restore the single continuous Agent conversation");
        execute(reopened, "agent.saveSettings", {{"apiKey", ""}});
        const auto invalid = execute(reopened, "agent.createResponse", {{"input", "test"}});
        check(invalid.at("ok") == false && invalid.at("code") == "MOGO_AGENT_API_KEY_REQUIRED",
              "Cleared native API key must block requests");

        check(reopened_transport_view->post_count == 1 &&
                  execute(reopened, "agent.getTurnMessages").at("data").at("items").size() == 3 &&
                  execute(reopened, "agent.getTurnLogs", {{"date", currentLocalDate()}}).at("data").size() == 3,
              "Cleared credentials must preserve history without a failed phantom turn");

        std::cout << "MoGo Agent native contract tests passed\n";
        return 0;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
