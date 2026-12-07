#include "mogo/core_shared/error.hpp"
#include "mogo/core_shared/sqlite_database.hpp"
#include "mogo/core_shared/sqlite_statement.hpp"
#include "mogo/mogo_agent/application/agent_service.hpp"
#include "mogo/mogo_agent/application/prompt_composer.hpp"
#include "mogo/mogo_agent/application/tools/safe_calculator.hpp"
#include "mogo/mogo_agent/application/tools/tool_runtime.hpp"
#include "mogo/mogo_agent/deepseek/deepseek_responses_provider.hpp"
#include "mogo/mogo_agent/json/json_settings_repository.hpp"
#include "mogo/mogo_agent/prompts/bundled_prompt_loader.hpp"
#include "mogo/mogo_agent/sqlite/sqlite_turn_log_repository.hpp"
#include "mogo/mogo_agent/tools/bundled_tool_catalog.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <chrono>
#include <ctime>
#include <deque>
#include <filesystem>
#include <fstream>
#include <functional>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <set>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace {

using mogo::core_shared::ApplicationError;
using namespace mogo::mogo_agent;

void check(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

void checkStrictFunctionSchema(const nlohmann::json& schema) {
    if (!schema.is_object()) throw std::runtime_error("Function schema must be an object");
    if (schema.value("type", "") == "object") {
        check(schema.value("additionalProperties", true) == false,
              "Strict object schemas must reject additional properties");
        check(schema.contains("properties") && schema.at("properties").is_object() &&
                  schema.contains("required") && schema.at("required").is_array(),
              "Strict object schemas must define properties and required fields");
        std::set<std::string> required;
        for (const auto& name : schema.at("required")) {
            check(name.is_string(), "Strict schema required fields must be strings");
            required.insert(name.get<std::string>());
        }
        check(required.size() == schema.at("properties").size(),
              "Every strict object property must be required");
        for (const auto& [name, property] : schema.at("properties").items()) {
            check(required.contains(name), "Every strict object property must be required");
            checkStrictFunctionSchema(property);
        }
    } else if (schema.value("type", "") == "array" && schema.contains("items")) {
        checkStrictFunctionSchema(schema.at("items"));
    }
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

struct TemporarySettings final {
    std::filesystem::path directory = std::filesystem::temp_directory_path() /
        ("mogo-agent-settings-" +
         std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()));

    [[nodiscard]] std::filesystem::path path() const { return directory / "settings.json"; }

    ~TemporarySettings() {
        std::error_code error;
        std::filesystem::remove_all(directory, error);
    }
};

class FakeHttpTransport final : public HttpTransport {
public:
    HttpResponse response{
        .status = 200,
        .body = R"({"id":"response-1","output_text":"回答","usage":{"input_tokens":100,"input_tokens_details":{"cached_tokens":75}}})"};
    std::deque<HttpResponse> responses;
    std::vector<std::string> stream_chunks;
    HttpResponse stream_response{.status = 200};
    HttpRequest request;
    bool fail{};
    int post_count{};
    std::size_t stream_chunks_consumed{};

    HttpResponse post(const HttpRequest& value) override {
        ++post_count;
        request = value;
        if (fail) throw std::runtime_error("network failed");
        if (!responses.empty()) {
            auto next = std::move(responses.front());
            responses.pop_front();
            return next;
        }
        return response;
    }

    HttpResponse postStream(const HttpRequest& value,
                            const HttpBodyChunkHandler& on_body) override {
        ++post_count;
        request = value;
        if (fail) throw std::runtime_error("network failed");
        stream_response.body.clear();
        stream_chunks_consumed = 0;
        for (const auto& chunk : stream_chunks) {
            ++stream_chunks_consumed;
            stream_response.body += chunk;
            if (on_body(chunk) == HttpStreamAction::complete) break;
        }
        return stream_response;
    }
};

class RecordingProvider final : public ModelProvider {
public:
    std::vector<ResponseRequest> requests;
    bool fail_next{};

    ProviderCallResult createResponse(const ResponseRequest& request) override {
        requests.push_back(request);
        if (fail_next) {
            fail_next = false;
            throw ApplicationError(502, "MOGO_AGENT_REQUEST_FAILED", "Simulated provider failure");
        }
        const auto number = std::to_string(requests.size());
        auto input = nlohmann::json::array();
        for (const auto& message : request.input) {
            input.push_back({
                {"role", message.role == AgentMessageRole::assistant ? "assistant" : "user"},
                {"content", message.content},
            });
        }
        return {
            .response = {.id = "response-" + number, .text = "answer-" + number},
            .turn = {
                .request_json = nlohmann::json{{"input", std::move(input)}}.dump(),
                .response_json = nlohmann::json{{"id", "response-" + number},
                                                {"output_text", "answer-" + number}}.dump(),
            },
        };
    }
};

class ScriptedProvider final : public ModelProvider {
public:
    std::deque<ProviderCallResult> results;
    std::vector<ResponseRequest> requests;

    ProviderCallResult createResponse(const ResponseRequest& request) override {
        requests.push_back(request);
        if (results.empty()) throw std::runtime_error("Missing scripted Provider result");
        auto result = std::move(results.front());
        results.pop_front();
        return result;
    }
};

class FakeToolCatalog final : public ToolCatalog {
public:
    FakeToolCatalog() {
        native_tools = {
            {.id = "skill_load", .provider_name = "skill_load", .kind = ToolKind::native,
             .description = "load", .input_schema_json = R"({"type":"object"})"},
        };
        regular_tool = {
            .id = "example_tool",
            .provider_name = "example_tool",
            .kind = ToolKind::regular,
            .description = "example",
            .input_schema_json = R"({"type":"object"})",
        };
        skill = {.id = "example-skill", .prompt = "Example skill prompt",
                 .tool_ids = {regular_tool.id}};
    }

    const std::vector<ToolDefinition>& nativeTools() const override { return native_tools; }
    std::optional<ToolDefinition> toolById(std::string_view id) const override {
        if (id == native_tools.front().id) return native_tools.front();
        if (id == regular_tool.id) return regular_tool;
        return std::nullopt;
    }
    std::optional<SkillDefinition> skillById(std::string_view id) const override {
        return id == skill.id ? std::optional<SkillDefinition>(skill) : std::nullopt;
    }

    std::vector<ToolDefinition> native_tools;
    ToolDefinition regular_tool;
    SkillDefinition skill;
};

ProviderCallResult toolCallResult(std::string call_id, std::string name,
                                  std::string arguments_json) {
    const auto item = nlohmann::json{
        {"type", "function_call"},
        {"call_id", call_id},
        {"name", name},
        {"arguments", arguments_json},
    };
    return {
        .turn = {.request_json = "{}", .response_json = nlohmann::json{{"output", {item}}}.dump()},
        .output_items_json = {item.dump()},
        .tool_calls = {{.call_id = std::move(call_id), .provider_name = std::move(name),
                        .arguments_json = std::move(arguments_json)}},
    };
}

ProviderCallResult textResult(std::string text, std::string id = "response-final") {
    return {
        .response = {.id = std::move(id), .text = text},
        .turn = {.request_json = "{}", .response_json = nlohmann::json{{"output_text", text}}.dump()},
    };
}

class ExactTokenEstimator final : public TokenEstimator {
public:
    std::size_t estimate(std::span<const AgentMessage> messages) const override {
        std::size_t result = 0;
        for (const auto& message : messages) result += message.content.size();
        return result;
    }
};

class InMemoryTurnLogRepository final : public TurnLogRepository {
public:
    void appendAsync(AgentTurnLogDraft draft) override {
        AgentTurnLog log;
        static_cast<AgentTurnLogDraft&>(log) = std::move(draft);
        log.id = next_id_++;
        log.created_at = "2026-12-01T00:00:00.000Z";
        log.log_date = "2026-12-01";
        logs.push_back(log);
    }

    void resetConversationContext() override {
        reset_after_turn_id_ = next_id_ - 1;
    }

    std::vector<ConversationTurn> listRecentCompletedTurns(std::size_t limit) override {
        std::vector<ConversationTurn> result;
        for (auto item = logs.rbegin(); item != logs.rend() && result.size() < limit; ++item) {
            if (item->id <= reset_after_turn_id_ ||
                item->status != AgentTurnLogStatus::completed) continue;
            result.push_back({
                .user_message = {.role = AgentMessageRole::user, .content = item->input},
                .provider_context_items_json = item->provider_context_items_json,
                .assistant_message = {.role = AgentMessageRole::assistant, .content = item->output},
            });
        }
        std::reverse(result.begin(), result.end());
        return result;
    }

    std::vector<AgentTurnLog> listByDate(const std::string& date) override {
        std::vector<AgentTurnLog> result;
        for (const auto& log : logs) {
            if (log.log_date == date) result.push_back(log);
        }
        return result;
    }

    AgentTurnPage listPage(std::optional<std::int64_t> before_id,
                           std::size_t page_size) override {
        AgentTurnPage page;
        for (auto item = logs.rbegin(); item != logs.rend(); ++item) {
            if (before_id && item->id >= *before_id) continue;
            if (page.turns.size() == page_size) {
                page.next_cursor = page.turns.back().id;
                break;
            }
            page.turns.push_back(*item);
        }
        std::reverse(page.turns.begin(), page.turns.end());
        return page;
    }

    std::vector<AgentTurnLog> logs;

private:
    std::int64_t next_id_{1};
    std::int64_t reset_after_turn_id_{};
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

void writeFixture(const std::filesystem::path& path, const std::string& content) {
    std::filesystem::create_directories(path.parent_path());
    std::ofstream output(path, std::ios::binary | std::ios::trunc);
    output << content;
}

std::string readMigration(const std::string& filename) {
    const auto path = std::filesystem::path(__FILE__).parent_path().parent_path() /
        "database/migrations" / filename;
    std::ifstream input(path, std::ios::binary);
    std::ostringstream content;
    content << input.rdbuf();
    if (!input || content.str().empty()) throw std::runtime_error("Unable to read migration fixture");
    return content.str();
}

void testBundledBasePromptComposition() {
    const auto bundled = loadBundledBasePrompt();
    const auto system = bundled.find("<!-- prompt-layer: system-base -->");
    const auto identity = bundled.find("<!-- prompt-layer: agent-identity -->");
    check(system == 0 && identity != std::string::npos && system < identity,
          "System base prompt must be the first bundled prompt layer");
    check(bundled.find("你是 MoGo 中的 personal Agent") != std::string::npos &&
              bundled.find("你的名称是 MoGo Agent") != std::string::npos,
          "Bundled prompt must contain the system base and Agent identity files");
    check(bundled.find("{{userProfile}}") == std::string::npos,
          "Disabled user context templates must not be sent to the Provider");

    const auto composed = composePromptLayers({
        {.id = "identity", .order = 200, .content = " identity "},
        {.id = "system", .order = 100, .content = " system "},
    });
    check(composed ==
              "<!-- prompt-layer: system -->\nsystem\n\n"
              "<!-- prompt-layer: identity -->\nidentity",
          "Prompt composition must be deterministic and ordered by manifest order");
}

void testSettingsPersistenceAndRequests() {
    TemporarySettings file;
    JsonSettingsRepository repository(file.path());
    check(repository.load().api_key.empty(), "First run must have empty settings");

    FakeHttpTransport transport;
    DeepSeekResponsesProvider provider(transport);
    InMemoryTurnLogRepository logs;
    AgentService service(provider, repository, logs);
    expectError("MOGO_AGENT_API_KEY_REQUIRED", [&] { service.createResponse("你好"); });
    check(logs.logs.empty() && transport.post_count == 0,
          "First-run missing credentials must not create history or call the Provider");
    check(service.saveSettings({.api_key = " secret-key "}).api_key_configured,
          "Saved API key must be reported as configured");
    check(service.getSettings().api_key_configured,
          "Settings status must not expose the API key");

    JsonSettingsRepository reopened(file.path());
    check(reopened.load().api_key == "secret-key", "API key must survive repository reopening");
    const auto base_prompt = loadBundledBasePrompt();
    AgentService reopened_service(provider, reopened, logs, base_prompt);
    const auto result = reopened_service.createResponse(" 你好 ");
    check(result.response.id == "response-1" && result.response.text == "回答",
          "Responses output was not parsed");
    check(result.provider_turns.size() == 1 &&
              result.provider_turns.front().request_json == transport.request.body &&
              result.provider_turns.front().response_json == transport.response.body,
          "Service response must expose the raw first Provider turn");
    check(result.provider_turns.front().performance &&
              result.provider_turns.front().performance->time_cost &&
              result.provider_turns.front().performance->time_cost->ttft_ms >= 0 &&
              result.provider_turns.front().performance->time_cost->ttlt_ms ==
                  result.provider_turns.front().performance->time_cost->ttft_ms,
          "A non-streaming Provider turn must expose one observable latency for TTFT and TTLT");
    check(result.provider_turns.front().performance->kv_cache &&
              result.provider_turns.front().performance->kv_cache->cache_hit_rate == 0.75,
          "A Provider turn must expose the cache hit rate from Responses usage");
    check(transport.request.url == "https://api.deepseek.com/responses", "Unexpected DeepSeek endpoint");
    check(transport.request.headers.at("Authorization") == "Bearer secret-key",
          "Persisted API key was not used");
    check(transport.request.body.starts_with("{\"instructions\":"),
          "System prompt must be serialized before the Provider input");
    check(nlohmann::json::parse(transport.request.body) ==
              nlohmann::json{{"instructions", base_prompt},
                             {"model", "deepseek-flash"},
                             {"input", nlohmann::json::array({
                                 {{"role", "user"}, {"content", "你好"}},
                             })},
                             {"stream", false}},
          "Unexpected Responses request body");
    check(transport.request.timeout_seconds == 660,
          "DeepSeek requests must cover the provider keep-alive window");

    transport.response = {
        .status = 200,
        .body = R"({"id":"response-2","output_text":"第二个回答"})",
    };
    const auto second_result = reopened_service.createResponse("你是谁");
    check(second_result.response.id == "response-2" &&
              second_result.response.text == "第二个回答",
          "Second turn response was not parsed");
    check(second_result.provider_turns.size() == 1 &&
              second_result.provider_turns.front().request_json == transport.request.body &&
              second_result.provider_turns.front().response_json == transport.response.body,
          "Service response must expose the raw second Provider turn");
    check(second_result.provider_turns.front().performance &&
              !second_result.provider_turns.front().performance->kv_cache,
          "Missing Provider usage must not invent a cache hit rate");
    check(nlohmann::json::parse(transport.request.body).at("input") ==
              nlohmann::json::array({
                  {{"role", "user"}, {"content", "你好"}},
                  {{"role", "assistant"}, {"content", "回答"}},
                  {{"role", "user"}, {"content", "你是谁"}},
              }),
          "Second turn must replay the first input and output before the current input");

    service.saveSettings({.api_key = ""});
    check(repository.load().api_key.empty(), "Clearing the API key must persist");
    check(!service.getSettings().api_key_configured, "Cleared API key must update settings status");
    const auto log_count = logs.logs.size();
    const auto request_count = transport.post_count;
    expectError("MOGO_AGENT_API_KEY_REQUIRED", [&] { service.createResponse("test"); });
    expectError("MOGO_AGENT_API_KEY_REQUIRED", [&] {
        service.createResponseStream("test", [](std::string_view) {});
    });
    check(logs.logs.size() == log_count && transport.post_count == request_count,
          "Missing credentials must not create an Agent turn or call the Provider");
    expectError("MOGO_AGENT_API_KEY_INVALID",
                [&] { service.saveSettings({.api_key = std::string(4'097, 'a')}); });
}

void testProviderErrors() {
    TemporarySettings file;
    JsonSettingsRepository repository(file.path());
    repository.save({.api_key = "key"});
    FakeHttpTransport transport;
    DeepSeekResponsesProvider provider(transport);
    InMemoryTurnLogRepository logs;
    AgentService service(provider, repository, logs);

    expectError("MOGO_AGENT_INPUT_INVALID", [&] { service.createResponse("  "); });
    transport.response = {.status = 401, .body = R"({"error":"unauthorized"})"};
    expectError("MOGO_AGENT_AUTH_FAILED", [&] { service.createResponse("test"); });
    transport.response = {.status = 200, .body = R"({"output":[]})"};
    expectError("MOGO_AGENT_EMPTY_RESPONSE", [&] { service.createResponse("test"); });
    transport.response.body = R"({"output":[{"content":[{"type":"output_text","text":"第一段"},{"type":"ignored","text":"忽略"},{"type":"output_text","text":"第二段"}]}]})";
    check(service.createResponse("test").response.text == "第一段\n\n第二段",
          "Nested output text was not joined");
    transport.fail = true;
    expectError("MOGO_AGENT_NETWORK_FAILED", [&] { service.createResponse("test"); });
}

void testTransientProviderRetries() {
    FakeHttpTransport transport;
    transport.responses = {
        {.status = 503, .body = R"({"error":"busy"})"},
        {.status = 200, .body = R"({"id":"response-2","output_text":"恢复"})"},
    };
    DeepSeekResponsesProvider provider(transport, {
        .max_attempts = 3,
        .retry_delay_milliseconds = 0,
    });
    const ResponseRequest request{
        .api_key = "key",
        .input = {{.role = AgentMessageRole::user, .content = "test"}},
    };

    check(provider.createResponse(request).response.text == "恢复",
          "A transient upstream failure must be retried");
    check(transport.post_count == 2, "A recovered request must stop retrying immediately");

    transport.post_count = 0;
    transport.responses = {
        {.status = 429, .body = R"({"error":"rate limited"})"},
        {.status = 429, .body = R"({"error":"rate limited"})"},
        {.status = 429, .body = R"({"error":"rate limited"})"},
    };
    expectError("MOGO_AGENT_RATE_LIMITED", [&] { (void)provider.createResponse(request); });
    check(transport.post_count == 3, "Rate limiting must use the bounded retry count");

    transport.post_count = 0;
    transport.responses = {{.status = 401, .body = R"({"error":"unauthorized"})"}};
    expectError("MOGO_AGENT_AUTH_FAILED", [&] { (void)provider.createResponse(request); });
    check(transport.post_count == 1, "Authentication failures must not be retried");
}

void testStreamingProviderResponse() {
    TemporarySettings file;
    JsonSettingsRepository repository(file.path());
    repository.save({.api_key = "key"});
    FakeHttpTransport transport;
    transport.stream_chunks = {
        "event: response.created\ndata: {\"type\":\"response.created\",\"response\":{\"id\":\"response-stream\"}}\n\n",
        "event: response.output_text.delta\ndata: {\"type\":\"response.output_text.delta\",\"delta\":\"你",
        "好\"}\n\nevent: response.output_text.delta\ndata: {\"type\":\"response.output_text.delta\",\"delta\":\"！\"}\n\n",
        "event: response.completed\ndata: {\"type\":\"response.completed\",\"response\":{\"id\":\"response-stream\",\"status\":\"completed\",\"output_text\":\"你好！\",\"usage\":{\"input_tokens\":80,\"input_tokens_details\":{\"cached_tokens\":20}}}}\n\n",
        "event: response.failed\ndata: {\"type\":\"response.failed\"}\n\n",
    };
    DeepSeekResponsesProvider provider(transport);
    InMemoryTurnLogRepository logs;
    AgentService service(provider, repository, logs);
    std::vector<std::string> deltas;

    const auto result = service.createResponseStream("测试", [&](std::string_view delta) {
        deltas.emplace_back(delta);
    });

    check(deltas == std::vector<std::string>({"你好", "！"}),
          "Streaming response must publish text deltas in order");
    check(transport.stream_chunks_consumed + 1 == transport.stream_chunks.size(),
          "Streaming response must stop reading after the completed event");
    check(result.response.id == "response-stream" && result.response.text == "你好！",
          "Streaming response must return the completed response");
    const auto request_json = nlohmann::json::parse(result.provider_turns.at(0).request_json);
    check(request_json.at("stream") == true,
          "Streaming Provider request must enable the Responses stream option");
    const auto final_response = nlohmann::json::parse(result.provider_turns.at(0).response_json);
    check(final_response.is_object() && final_response.at("id") == "response-stream" &&
              final_response.at("status") == "completed" &&
              final_response.at("output_text") == "你好！",
          "Provider log must retain the final completed response object");
    check(!final_response.contains("type") && !final_response.contains("delta"),
          "Provider log must not include SSE event envelopes or intermediate deltas");
    check(result.provider_turns.at(0).performance &&
              result.provider_turns.at(0).performance->time_cost &&
              result.provider_turns.at(0).performance->time_cost->ttft_ms >= 0 &&
              result.provider_turns.at(0).performance->time_cost->ttlt_ms >=
                  result.provider_turns.at(0).performance->time_cost->ttft_ms,
          "Streaming Provider performance must preserve TTFT and TTLT ordering");
    check(result.provider_turns.at(0).performance->kv_cache &&
              result.provider_turns.at(0).performance->kv_cache->cache_hit_rate == 0.25,
          "Streaming Provider performance must parse cache usage from the completed response");

    transport.response = {.status = 200, .body = R"({"id":"response-next","output_text":"继续回答"})"};
    service.createResponse("继续");
    const auto next_input = nlohmann::json::parse(transport.request.body).at("input");
    check(next_input.at(1).at("content") == "你好！",
          "Completed streaming text must be committed to short-term memory");
}

void testStreamingFailureDoesNotCreateTurn() {
    TemporarySettings file;
    JsonSettingsRepository repository(file.path());
    repository.save({.api_key = "key"});
    FakeHttpTransport transport;
    transport.stream_chunks = {
        "event: response.output_text.delta\ndata: {\"type\":\"response.output_text.delta\",\"delta\":\"部分\"}\n\n",
        "event: response.incomplete\ndata: {\"type\":\"response.incomplete\",\"response\":{\"id\":\"incomplete\"}}\n\n",
    };
    DeepSeekResponsesProvider provider(transport);
    InMemoryTurnLogRepository logs;
    AgentService service(provider, repository, logs);

    expectError("MOGO_AGENT_REQUEST_FAILED", [&] {
        service.createResponseStream("失败问题", [](std::string_view) {});
    });
    transport.response = {.status = 200, .body = R"({"id":"response-next","output_text":"正常"})"};
    service.createResponse("下一题");
    const auto input = nlohmann::json::parse(transport.request.body).at("input");
    check(input.size() == 1 && input.at(0).at("content") == "下一题",
          "An incomplete stream must not be committed to short-term memory");
}

void testStreamingPerformanceFallsBackToCompletedResponse() {
    FakeHttpTransport transport;
    transport.stream_chunks = {
        "event: response.completed\ndata: {\"type\":\"response.completed\",\"response\":{\"id\":\"response-stream\",\"status\":\"completed\",\"output_text\":\"完整回答\"}}\n\n",
    };
    DeepSeekResponsesProvider provider(transport);
    const ResponseRequest request{
        .api_key = "key",
        .input = {{.role = AgentMessageRole::user, .content = "test"}},
    };

    const auto result = provider.createResponseStream(request, [](std::string_view) {});
    check(result.response.text == "完整回答" && result.turn.performance &&
              result.turn.performance->time_cost &&
              result.turn.performance->time_cost->ttft_ms ==
                  result.turn.performance->time_cost->ttlt_ms,
          "A completed response without deltas must use one fallback observation time");
}

void testCorruptAndFutureSettings() {
    TemporarySettings file;
    for (const auto& content : {std::string("{broken"), std::string("[]"),
                                std::string(R"({"schemaVersion":1})"),
                                std::string(R"({"schemaVersion":1,"apiKey":123})")}) {
        writeFixture(file.path(), content);
        JsonSettingsRepository repository(file.path());
        expectError("MOGO_AGENT_SETTINGS_READ_FAILED", [&] { (void)repository.load(); });
        expectError("MOGO_AGENT_SETTINGS_WRITE_FAILED",
                    [&] { repository.save({.api_key = "replacement"}); });
    }

    writeFixture(file.path(), R"({"schemaVersion":2,"apiKey":"future"})");
    JsonSettingsRepository repository(file.path());
    expectError("MOGO_AGENT_SETTINGS_VERSION_UNSUPPORTED", [&] { (void)repository.load(); });
    expectError("MOGO_AGENT_SETTINGS_VERSION_UNSUPPORTED",
                [&] { repository.save({.api_key = "replacement"}); });
}

void testFailedWrite() {
    TemporarySettings file;
    JsonSettingsRepository repository(file.path());
    repository.save({.api_key = "original"});
    std::filesystem::create_directory(file.path().string() + ".tmp");
    expectError("MOGO_AGENT_SETTINGS_WRITE_FAILED",
                [&] { repository.save({.api_key = "replacement"}); });
    check(repository.load().api_key == "original", "Failed write must preserve the previous API key");
}

void testConversationTurnLimit() {
    check(ConversationLimits{}.max_completed_turns == 50,
          "Default conversation limit must retain at most 50 completed turns");
    check(ConversationLimits{}.max_context_tokens == 500'000,
          "Default conversation token budget must be 500,000");

    TemporarySettings file;
    JsonSettingsRepository repository(file.path());
    repository.save({.api_key = "key"});
    RecordingProvider provider;
    ExactTokenEstimator estimator;
    InMemoryTurnLogRepository logs;
    AgentService service(provider, repository, logs, estimator, {
        .max_completed_turns = 3,
        .max_context_tokens = 10'000,
    });

    service.createResponse("question-1");
    service.createResponse("question-2");
    service.createResponse("question-3");
    const auto fourth_result = service.createResponse("question-4");

    const auto& input = provider.requests.at(3).input;
    check(input.size() == 5, "Fourth request must contain two retained turns and current input");
    check(input.at(0).role == AgentMessageRole::user && input.at(0).content == "question-2",
          "FIFO turn limit did not evict the oldest user message");
    check(input.at(1).role == AgentMessageRole::assistant && input.at(1).content == "answer-2",
          "FIFO turn limit did not retain the paired assistant response");
    check(input.at(2).content == "question-3" && input.at(3).content == "answer-3" &&
              input.at(4).content == "question-4",
          "Retained turns were not replayed in chronological order");
    const auto logged_input = nlohmann::json::parse(
        fourth_result.provider_turns.at(0).request_json).at("input");
    check(logged_input.size() == input.size() &&
              logged_input.front().at("content") == input.front().content &&
              logged_input.back().at("content") == input.back().content,
          "Provider log request must match the FIFO-truncated Provider request");
}

void testPersistedConversationRestoreUsesSuccessfulTurnsAndLimits() {
    TemporarySettings file;
    JsonSettingsRepository repository(file.path());
    repository.save({.api_key = "key"});
    RecordingProvider provider;
    ExactTokenEstimator estimator;
    InMemoryTurnLogRepository logs;
    logs.appendAsync({
        .input = "question-1",
        .output = "answer-1",
        .status = AgentTurnLogStatus::completed,
    });
    logs.appendAsync({
        .input = "failed-question",
        .status = AgentTurnLogStatus::failed,
        .error_code = "MOGO_AGENT_REQUEST_FAILED",
    });
    logs.appendAsync({
        .input = "question-2",
        .output = "answer-2",
        .status = AgentTurnLogStatus::completed,
    });
    logs.appendAsync({
        .input = "question-3",
        .output = "answer-3",
        .status = AgentTurnLogStatus::completed,
    });

    AgentService service(provider, repository, logs, estimator, {
        .max_completed_turns = 3,
        .max_context_tokens = 10'000,
    });
    service.createResponse("question-4");

    const auto& input = provider.requests.front().input;
    check(input.size() == 5 && input.at(0).content == "question-2" &&
              input.at(1).content == "answer-2" && input.at(2).content == "question-3" &&
              input.at(3).content == "answer-3" && input.at(4).content == "question-4",
          "Restored conversation must ignore failed turns and reserve room for the current turn");
}

void testConversationContextResetPreservesHistoryAndPersistsBoundary() {
    TemporarySettings file;
    const auto database_path = (file.directory / "mogo.db").string();
    JsonSettingsRepository settings(file.path());
    settings.save({.api_key = "key"});

    {
        SqliteTurnLogRepository repository(database_path);
        RecordingProvider provider;
        AgentService service(provider, settings, repository);

        service.createResponse("before-reset");
        service.clearContext();

        const auto messages = service.getTurnMessages(std::nullopt);
        const auto logs = service.getTurnLogs(currentLocalDate());
        check(messages.turns.size() == 1 && messages.turns.front().input == "before-reset" &&
                  logs.size() == 1 && logs.front().input == "before-reset",
              "Resetting context must preserve persisted messages and Provider logs");

        service.createResponse("after-reset");
        check(provider.requests.at(1).input.size() == 1 &&
                  provider.requests.at(1).input.front().content == "after-reset",
              "The first request after a context reset must not replay older turns");
    }

    {
        SqliteTurnLogRepository repository(database_path);
        RecordingProvider provider;
        AgentService service(provider, settings, repository);

        service.createResponse("after-reopen");
        const auto& input = provider.requests.front().input;
        check(input.size() == 3 && input.at(0).content == "after-reset" &&
                  input.at(1).content == "answer-2" &&
                  input.at(2).content == "after-reopen",
              "Reopening the Agent must restore only turns created after the reset boundary");
        check(service.getTurnMessages(std::nullopt).turns.size() == 3 &&
                  service.getTurnLogs(currentLocalDate()).size() == 3,
              "A persisted context boundary must not delete historical turns or logs");
    }
}

void testConversationTokenLimit() {
    TemporarySettings file;
    JsonSettingsRepository repository(file.path());
    repository.save({.api_key = "key"});
    RecordingProvider provider;
    ExactTokenEstimator estimator;
    InMemoryTurnLogRepository logs;
    AgentService service(provider, repository, logs, estimator, {
        .max_completed_turns = 50,
        .max_context_tokens = 15,
    });

    service.createResponse("1111");
    service.createResponse("22");
    const auto third_result = service.createResponse("333");

    const auto& input = provider.requests.at(2).input;
    check(input.size() == 3, "Token budget must evict one complete oldest turn");
    check(input.at(0).content == "22" && input.at(1).content == "answer-2" &&
              input.at(2).content == "333",
          "Token budget must preserve paired turns in chronological order");
    const auto logged_input = nlohmann::json::parse(
        third_result.provider_turns.at(0).request_json).at("input");
    check(logged_input.size() == input.size() &&
              logged_input.front().at("content") == "22" &&
              logged_input.back().at("content") == "333",
          "Provider log request must match the token-truncated Provider request");

    RecordingProvider oversized_provider;
    AgentService oversized_service(oversized_provider, repository, logs, estimator, {
        .max_completed_turns = 50,
        .max_context_tokens = 3,
    });
    expectError("MOGO_AGENT_CONTEXT_TOO_LARGE",
                [&] { oversized_service.createResponse("abc"); });
    check(oversized_provider.requests.empty(),
          "An oversized current turn must not be sent to the provider");
}

void testFailedRequestDoesNotCreateTurn() {
    TemporarySettings file;
    JsonSettingsRepository repository(file.path());
    repository.save({.api_key = "key"});
    RecordingProvider provider;
    InMemoryTurnLogRepository logs;
    AgentService service(provider, repository, logs);

    provider.fail_next = true;
    expectError("MOGO_AGENT_REQUEST_FAILED", [&] { service.createResponse("failed question"); });
    service.createResponse("next question");

    const auto& input = provider.requests.at(1).input;
    check(input.size() == 1 && input.front().content == "next question",
          "A failed request must not be committed as a completed turn");
    check(logs.logs.size() == 2 && logs.logs.front().status == AgentTurnLogStatus::failed &&
              logs.logs.front().error_code == "MOGO_AGENT_REQUEST_FAILED" &&
              logs.logs.back().status == AgentTurnLogStatus::completed,
          "Failed and completed Agent turns must be persisted independently from memory");
}

void testTurnLogSqlitePersistence() {
    TemporarySettings file;
    const auto database_path = (file.directory / "mogo.db").string();
    std::string log_date;
    {
        SqliteTurnLogRepository repository(database_path);
        repository.appendAsync({
            .input = "你好",
            .output = "回答",
            .response_id = "response-1",
            .status = AgentTurnLogStatus::completed,
            .provider_turns = {
                {
                    .request_json = R"({"step":1})",
                    .response_json = R"({"result":1})",
                    .performance = ProviderPerformance{
                        .time_cost = ProviderTimeCost{.ttft_ms = 12, .ttlt_ms = 34},
                        .kv_cache = ProviderKvCache{.cache_hit_rate = 0.75},
                    },
                },
                {.request_json = R"({"step":2})", .response_json = R"({"result":2})"},
            },
            .provider_context_items_json = {
                R"({"type":"function_call","call_id":"call-1","name":"calc_eval","arguments":"{\"expression\":\"1+1\"}"})",
                R"({"type":"function_call_output","call_id":"call-1","output":"{\"result\":\"2\"}"})",
            },
        });
        log_date = currentLocalDate();
        repository.appendAsync({
            .input = "失败输入",
            .status = AgentTurnLogStatus::failed,
            .error_code = "MOGO_AGENT_REQUEST_FAILED",
        });
    }

    SqliteTurnLogRepository reopened(database_path);
    const auto logs = reopened.listByDate(log_date);
    check(logs.size() == 2, "Agent turn logs must survive SQLite repository reopening");
    check(logs.front().input == "你好" && logs.front().output == "回答" &&
              logs.front().response_id == "response-1" &&
              logs.front().provider_turns.size() == 2 &&
              logs.front().provider_turns[0].request_json == R"({"step":1})" &&
              logs.front().provider_turns[0].performance &&
              logs.front().provider_turns[0].performance->time_cost &&
              logs.front().provider_turns[0].performance->time_cost->ttft_ms == 12 &&
              logs.front().provider_turns[0].performance->time_cost->ttlt_ms == 34 &&
              logs.front().provider_turns[0].performance->kv_cache &&
              logs.front().provider_turns[0].performance->kv_cache->cache_hit_rate == 0.75 &&
              logs.front().provider_turns[1].request_json == R"({"step":2})" &&
              !logs.front().provider_turns[1].performance,
          "Provider turns must retain their order under the parent Agent turn");
    check(logs.back().status == AgentTurnLogStatus::failed &&
              logs.back().error_code == "MOGO_AGENT_REQUEST_FAILED",
          "Failed Agent turn metadata must be persisted");
    check(reopened.listByDate("1970-01-01").empty(),
          "Date filtering must not return turns from another local date");

    JsonSettingsRepository settings(file.path());
    RecordingProvider provider;
    AgentService service(provider, settings, reopened);
    expectError("VALIDATION_ERROR", [&] { service.getTurnLogs("2026-02-30"); });

    settings.save({.api_key = "key"});
    service.createResponse("继续");
    const auto& restored_input = provider.requests.front().ordered_input;
    check(provider.requests.size() == 1 && restored_input.size() == 5 &&
              restored_input.at(0).kind == ProviderInputItemKind::message &&
              restored_input.at(0).message.content == "你好" &&
              nlohmann::json::parse(restored_input.at(1).raw_json).at("type") == "function_call" &&
              nlohmann::json::parse(restored_input.at(2).raw_json).at("type") == "function_call_output" &&
              restored_input.at(3).kind == ProviderInputItemKind::message &&
              restored_input.at(3).message.content == "回答" &&
              restored_input.at(4).message.content == "继续",
          "A reopened Agent service must restore Tool context in the single SQLite conversation");
}

void testProviderContextAuditMigration() {
    TemporarySettings file;
    const auto database_path = (file.directory / "v009-mogo.db").string();
    mogo::core_shared::SqliteDatabase database(database_path);
    database.execute(readMigration("V005__mogo_agent_turn_logs.sql"));
    database.execute(readMigration("V009__mogo_agent_provider_context.sql"));
    database.execute(
        "INSERT INTO mogo_agent_turn_logs "
        "(input, output, status, created_at, log_date) VALUES "
        "('legacy', 'answer', 'completed', '2026-01-01T00:00:00.000Z', '2026-01-01')");
    mogo::core_shared::Statement query(
        database.handle(),
        "SELECT provider_context_json FROM mogo_agent_turn_logs WHERE input = 'legacy'");
    check(query.row() && query.text(0) == "[]",
          "V009 must add an empty Provider context to existing Agent turn rows");
}

void testProviderPerformanceMigration() {
    TemporarySettings file;
    const auto database_path = (file.directory / "legacy-mogo.db").string();
    const auto log_date = currentLocalDate();
    {
        mogo::core_shared::SqliteDatabase database(database_path);
        database.execute(readMigration("V005__mogo_agent_turn_logs.sql"));
        database.execute(
            "INSERT INTO mogo_agent_turn_logs "
            "(id, input, output, status, created_at, log_date) VALUES "
            "(1, 'legacy', 'answer', 'completed', '2026-01-01T00:00:00.000Z', '" +
            log_date + "')");
        database.execute(
            "INSERT INTO mogo_agent_provider_turn_logs "
            "(agent_turn_id, sequence_number, request_json, response_json) VALUES "
            "(1, 0, '{}', '{}')");
    }

    {
        SqliteTurnLogRepository repository(database_path);
        const auto legacy_logs = repository.listByDate(log_date);
        check(legacy_logs.size() == 1 && legacy_logs.front().provider_turns.size() == 1 &&
                  !legacy_logs.front().provider_turns.front().performance &&
                  repository.listRecentCompletedTurns(1).front().provider_context_items_json.empty(),
              "Legacy Provider turns must migrate with empty performance and Tool context data");
        repository.appendAsync({
            .input = "measured",
            .output = "answer",
            .status = AgentTurnLogStatus::completed,
            .provider_turns = {{
                .request_json = R"({"step":1})",
                .response_json = R"({"result":1})",
                .performance = ProviderPerformance{
                    .time_cost = ProviderTimeCost{.ttft_ms = 7, .ttlt_ms = 19},
                    .kv_cache = ProviderKvCache{.cache_hit_rate = 0.5},
                },
            }},
        });
    }

    SqliteTurnLogRepository reopened(database_path);
    const auto migrated_logs = reopened.listByDate(log_date);
    check(migrated_logs.size() == 2 && migrated_logs.back().provider_turns.size() == 1 &&
              migrated_logs.back().provider_turns.front().performance &&
              migrated_logs.back().provider_turns.front().performance->time_cost &&
              migrated_logs.back().provider_turns.front().performance->time_cost->ttft_ms == 7 &&
              migrated_logs.back().provider_turns.front().performance->time_cost->ttlt_ms == 19 &&
              migrated_logs.back().provider_turns.front().performance->kv_cache &&
              migrated_logs.back().provider_turns.front().performance->kv_cache->cache_hit_rate == 0.5,
          "The V005 schema must migrate before persisting Provider performance metrics");
}

void testTurnLogWritesDoNotBlockAgentPath() {
    TemporarySettings file;
    const auto database_path = (file.directory / "mogo.db").string();
    SqliteTurnLogRepository repository(database_path);
    mogo::core_shared::SqliteDatabase blocker(database_path);
    blocker.execute("BEGIN EXCLUSIVE");

    const auto start = std::chrono::steady_clock::now();
    repository.appendAsync({
        .input = "异步日志",
        .output = "完成",
        .status = AgentTurnLogStatus::completed,
    });
    const auto elapsed = std::chrono::steady_clock::now() - start;
    check(elapsed < std::chrono::milliseconds(250),
          "Enqueuing an Agent turn log must not wait for the SQLite writer");

    blocker.execute("COMMIT");
    check(repository.listByDate(currentLocalDate()).size() == 1,
          "The background writer must persist a queued turn after the database unlocks");
}

void testTurnMessageCursorPagination() {
    TemporarySettings file;
    const auto database_path = (file.directory / "mogo.db").string();
    SqliteTurnLogRepository repository(database_path);
    JsonSettingsRepository settings(file.path());
    RecordingProvider provider;
    AgentService service(provider, settings, repository);

    for (int number = 1; number <= 12; ++number) {
        repository.appendAsync({
            .input = "turn-" + std::to_string(number),
            .output = "answer-" + std::to_string(number),
            .status = AgentTurnLogStatus::completed,
        });
    }

    const auto first = service.getTurnMessages(std::nullopt);
    check(first.turns.size() == 5 && first.turns.front().input == "turn-8" &&
              first.turns.back().input == "turn-12" && first.next_cursor,
          "The first message page must contain the latest five turns in display order");

    repository.appendAsync({
        .input = "turn-13",
        .output = "answer-13",
        .status = AgentTurnLogStatus::completed,
    });
    const auto second = service.getTurnMessages(std::to_string(*first.next_cursor));
    check(second.turns.size() == 5 && second.turns.front().input == "turn-3" &&
              second.turns.back().input == "turn-7" && second.next_cursor,
          "A cursor page must remain stable when newer turns are inserted");

    const auto third = service.getTurnMessages(std::to_string(*second.next_cursor));
    check(third.turns.size() == 2 && third.turns.front().input == "turn-1" &&
              third.turns.back().input == "turn-2" && !third.next_cursor,
          "The final message page must expose the remaining turns without another cursor");

    const auto refreshed = service.getTurnMessages(std::nullopt);
    check(refreshed.turns.front().input == "turn-9" &&
              refreshed.turns.back().input == "turn-13",
          "Refreshing the first page must include newly persisted turns");
    expectError("VALIDATION_ERROR", [&] { service.getTurnMessages("invalid"); });
    expectError("VALIDATION_ERROR", [&] { service.getTurnMessages("0"); });
}


void testBundledNativeToolCatalogAndExecution() {
    BundledToolCatalog catalog;
    const auto& tools = catalog.nativeTools();
    check(tools.size() == 5, "The bundled catalog must expose five native Tools");
    std::set<std::string> ids;
    std::set<std::string> provider_names;
    for (const auto& tool : tools) {
        ids.insert(tool.id);
        provider_names.insert(tool.provider_name);
        check(tool.kind == ToolKind::native && !tool.input_schema_json.empty(),
              "Every bundled native Tool must include its input schema");
    }
    check(ids == std::set<std::string>({"ask_for_input", "calc_eval", "memory_search",
                                        "skill_load", "time_now"}) &&
              provider_names == ids,
          "Bundled native Tool IDs and Provider names mismatch");

    ToolRuntime runtime(catalog);
    auto memory = nlohmann::json::parse(runtime.execute({
        .call_id = "memory", .provider_name = "memory_search",
        .arguments_json = R"({"query":"hello","limit":5})",
    }).output_json);
    check(memory.at("available") == false && memory.at("code") == "MEMORY_NOT_READY" &&
              memory.at("results").empty(),
          "memory_search must explicitly report that memory is not ready");

    auto calculation = nlohmann::json::parse(runtime.execute({
        .call_id = "calc", .provider_name = "calc_eval",
        .arguments_json = R"({"expression":"(12 + 3) * 4"})",
    }).output_json);
    check(calculation.at("result") == "60", "calc_eval returned an incorrect result");
    auto rejected = nlohmann::json::parse(runtime.execute({
        .call_id = "calc-bad", .provider_name = "calc_eval",
        .arguments_json = R"({"expression":"1 / 0"})",
    }).output_json);
    check(rejected.at("ok") == false &&
              rejected.at("error").at("code") == "CALC_DIVISION_BY_ZERO",
          "calc_eval must reject division by zero without executing arbitrary code");

    auto now = nlohmann::json::parse(runtime.execute({
        .call_id = "time", .provider_name = "time_now", .arguments_json = "{}",
    }).output_json);
    check(now.at("localDateTime").is_string() && now.at("utcDateTime").is_string() &&
              now.at("timezoneOffset").is_string() && now.at("unixTimeMilliseconds").is_number_integer(),
          "time_now must return local, UTC, timezone, and Unix time fields");

    auto missing_skill = nlohmann::json::parse(runtime.execute({
        .call_id = "skill", .provider_name = "skill_load",
        .arguments_json = R"({"skillIds":["missing"]})",
    }).output_json);
    check(missing_skill.at("error").at("code") == "SKILL_NOT_FOUND",
          "skill_load must reject unknown Skills with a structured Tool error");
}

void testSkillLoadIsIdempotentAndGatesRegularTools() {
    FakeToolCatalog catalog;
    ToolRuntime runtime(catalog);
    check(runtime.availableTools().size() == 1,
          "Regular Tools must not be available before their Skill is loaded");
    const ToolCall load{
        .call_id = "load", .provider_name = "skill_load",
        .arguments_json = R"({"skillIds":["example-skill"]})",
    };
    const auto first = nlohmann::json::parse(runtime.execute(load).output_json);
    check(first.at("loadedSkillIds") == nlohmann::json::array({"example-skill"}) &&
              first.at("toolIds") == nlohmann::json::array({"example_tool"}) &&
              runtime.availableTools().size() == 2 &&
              runtime.composeInstructions("base").find("Example skill prompt") != std::string::npos,
          "skill_load must expose only the loaded Skill's regular Tools and prompt");
    const auto second = nlohmann::json::parse(runtime.execute(load).output_json);
    check(second.at("loadedSkillIds").empty() &&
              second.at("alreadyLoadedSkillIds") == nlohmann::json::array({"example-skill"}) &&
              runtime.availableTools().size() == 2,
          "skill_load must be idempotent");
    runtime.clear();
    check(runtime.availableTools().size() == 1 &&
              runtime.composeInstructions("base") == "base",
          "Clearing Agent context must clear loaded Skills and dynamic Tools");
}

void testProviderSerializesFunctionTools() {
    FakeHttpTransport transport;
    DeepSeekResponsesProvider provider(transport);
    BundledToolCatalog catalog;
    const ResponseRequest request{
        .api_key = "key",
        .input = {{.role = AgentMessageRole::user, .content = "test"}},
        .tools = catalog.nativeTools(),
    };
    provider.createResponse(request);
    const auto body = nlohmann::json::parse(transport.request.body);
    check(body.at("tools").size() == 5 && body.at("parallel_tool_calls") == false,
          "Provider request must expose native Function Tools and disable parallel calls");
    for (const auto& tool : body.at("tools")) {
        check(tool.at("type") == "function" && tool.at("name").is_string() &&
                  tool.at("parameters").is_object() && tool.at("strict") == true,
              "Provider Function Tool shape mismatch");
        checkStrictFunctionSchema(tool.at("parameters"));
    }
}

void testAgentExecutesToolLoopAndPairsOutputs() {
    TemporarySettings file;
    JsonSettingsRepository settings(file.path());
    settings.save({.api_key = "key"});
    InMemoryTurnLogRepository logs;
    BundledToolCatalog catalog;
    ScriptedProvider provider;
    provider.results.push_back(toolCallResult("call-calc", "calc_eval",
                                              R"({"expression":"2 + 3 * 4"})"));
    provider.results.push_back(textResult("结果是 14"));
    AgentService service(provider, settings, logs, catalog, "base");

    const auto result = service.createResponse("帮我算一下");
    check(result.status == AgentRunStatus::completed && result.response.text == "结果是 14" &&
              result.provider_turns.size() == 2 && provider.requests.size() == 2,
          "Agent Tool loop must continue until the Provider returns final text");
    const auto& continuation = provider.requests.at(1).continuation_items_json;
    check(continuation.size() == 2,
          "A Tool call must be followed by exactly one matching Tool output");
    const auto call = nlohmann::json::parse(continuation.at(0));
    const auto output = nlohmann::json::parse(continuation.at(1));
    check(call.at("call_id") == "call-calc" && output.at("call_id") == "call-calc" &&
              output.at("type") == "function_call_output" &&
              nlohmann::json::parse(output.at("output").get<std::string>()).at("result") == "14" &&
              logs.logs.size() == 1 && logs.logs.front().provider_turns.size() == 2,
          "Tool call/output pairing or atomic Provider Turn logging mismatch");
}

void testToolContextContinuesAcrossAgentTurns() {
    TemporarySettings file;
    JsonSettingsRepository settings(file.path());
    settings.save({.api_key = "key"});
    InMemoryTurnLogRepository logs;
    BundledToolCatalog catalog;
    ScriptedProvider provider;
    provider.results.push_back(toolCallResult("call-calc", "calc_eval",
                                              R"({"expression":"6 * 7"})"));
    provider.results.push_back(textResult("结果是 42", "response-first"));
    provider.results.push_back(textResult("我记得上一轮计算", "response-second"));
    AgentService service(provider, settings, logs, catalog, "base");

    service.createResponse("第一轮");
    service.createResponse("第二轮");

    const auto& input = provider.requests.at(2).ordered_input;
    check(input.size() == 5 && input.at(0).kind == ProviderInputItemKind::message &&
              input.at(0).message.role == AgentMessageRole::user &&
              input.at(0).message.content == "第一轮" &&
              input.at(1).kind == ProviderInputItemKind::raw_json &&
              input.at(2).kind == ProviderInputItemKind::raw_json &&
              input.at(3).kind == ProviderInputItemKind::message &&
              input.at(3).message.role == AgentMessageRole::assistant &&
              input.at(3).message.content == "结果是 42" &&
              input.at(4).kind == ProviderInputItemKind::message &&
              input.at(4).message.content == "第二轮",
          "The next Agent turn must replay the complete prior Tool turn in order");
    const auto call = nlohmann::json::parse(input.at(1).raw_json);
    const auto output = nlohmann::json::parse(input.at(2).raw_json);
    check(call.at("type") == "function_call" && call.at("call_id") == "call-calc" &&
              output.at("type") == "function_call_output" &&
              output.at("call_id") == "call-calc",
          "Persisted Tool call/output items must retain their call_id pairing");
}

void testAskForInputPausesAndContinuesOneTurn() {
    TemporarySettings file;
    JsonSettingsRepository settings(file.path());
    settings.save({.api_key = "key"});
    InMemoryTurnLogRepository logs;
    BundledToolCatalog catalog;
    ScriptedProvider provider;
    provider.results.push_back(toolCallResult(
        "call-ask", "ask_for_input",
        R"({"question":"选择方案","options":[{"id":"simple","label":"简洁"},{"id":"full","label":"完整"}]})"));
    provider.results.push_back(textResult("已按简洁方案继续"));
    AgentService service(provider, settings, logs, catalog);

    const auto paused = service.createResponse("帮我决定");
    check(paused.status == AgentRunStatus::requires_input && paused.input_request &&
              paused.input_request->options.size() == 2 && logs.logs.empty(),
          "ask_for_input must pause without persisting a partial Agent turn");
    expectError("MOGO_AGENT_INPUT_PENDING", [&] { service.createResponse("新的问题"); });
    const auto completed = service.submitInput({
        .request_id = paused.input_request->id,
        .selected_option_id = "simple",
    });
    check(completed.status == AgentRunStatus::completed &&
              completed.response.text == "已按简洁方案继续" && logs.logs.size() == 1 &&
              completed.provider_turns.size() == 2,
          "Submitting an ask_for_input answer must resume and complete the same Agent turn");
    const auto output = nlohmann::json::parse(
        provider.requests.at(1).continuation_items_json.back());
    const auto answer = nlohmann::json::parse(output.at("output").get<std::string>());
    check(output.at("call_id") == "call-ask" && answer.at("selectedOptionId") == "simple" &&
              answer.at("selectedOptionLabel") == "简洁" && answer.at("customInput").is_null(),
          "ask_for_input answer must retain the selected option and call_id");
}


}  // namespace

int main() {
    const std::vector<std::pair<std::string, std::function<void()>>> tests = {
        {"bundled base prompt composition", testBundledBasePromptComposition},
        {"bundled native Tool catalog and execution", testBundledNativeToolCatalogAndExecution},
        {"Skill loading and regular Tool gating", testSkillLoadIsIdempotentAndGatesRegularTools},
        {"Provider Function Tool serialization", testProviderSerializesFunctionTools},
        {"Agent Tool loop and call/output pairing", testAgentExecutesToolLoopAndPairsOutputs},
        {"Tool context continuity across Agent turns", testToolContextContinuesAcrossAgentTurns},
        {"ask_for_input pause and continue", testAskForInputPausesAndContinuesOneTurn},
        {"settings persistence and requests", testSettingsPersistenceAndRequests},
        {"provider errors", testProviderErrors},
        {"transient provider retries", testTransientProviderRetries},
        {"streaming provider response", testStreamingProviderResponse},
        {"streaming performance fallback", testStreamingPerformanceFallsBackToCompletedResponse},
        {"streaming failure is not remembered", testStreamingFailureDoesNotCreateTurn},
        {"corrupt and future settings", testCorruptAndFutureSettings},
        {"failed settings write", testFailedWrite},
        {"conversation turn limit", testConversationTurnLimit},
        {"persisted conversation restore",
         testPersistedConversationRestoreUsesSuccessfulTurnsAndLimits},
        {"conversation context reset",
         testConversationContextResetPreservesHistoryAndPersistsBoundary},
        {"conversation token limit", testConversationTokenLimit},
        {"failed request is not remembered", testFailedRequestDoesNotCreateTurn},
        {"turn log SQLite persistence", testTurnLogSqlitePersistence},
        {"Provider context audit migration", testProviderContextAuditMigration},
        {"Provider performance migration", testProviderPerformanceMigration},
        {"turn log writes do not block Agent path", testTurnLogWritesDoNotBlockAgentPath},
        {"turn message cursor pagination", testTurnMessageCursorPagination},
    };
    int failures = 0;
    for (const auto& [name, test] : tests) {
        try {
            test();
            std::cout << "[PASS] " << name << '\n';
        } catch (const std::exception& error) {
            ++failures;
            std::cerr << "[FAIL] " << name << ": " << error.what() << '\n';
        }
    }
    return failures == 0 ? 0 : 1;
}
