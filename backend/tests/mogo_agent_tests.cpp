#include "mogo/core_shared/error.hpp"
#include "mogo/mogo_agent/application/agent_service.hpp"
#include "mogo/mogo_agent/deepseek/deepseek_responses_provider.hpp"
#include "mogo/mogo_agent/json/json_settings_repository.hpp"

#include <nlohmann/json.hpp>

#include <chrono>
#include <filesystem>
#include <fstream>
#include <functional>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace {

using mogo::core_shared::ApplicationError;
using namespace mogo::mogo_agent;

void check(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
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
    HttpResponse response{.status = 200, .body = R"({"id":"response-1","output_text":"回答"})"};
    HttpRequest request;
    bool fail{};

    HttpResponse post(const HttpRequest& value) override {
        request = value;
        if (fail) throw std::runtime_error("network failed");
        return response;
    }
};

class RecordingProvider final : public ModelProvider {
public:
    std::vector<ResponseRequest> requests;
    bool fail_next{};

    AgentResponse createResponse(const ResponseRequest& request) override {
        requests.push_back(request);
        if (fail_next) {
            fail_next = false;
            throw ApplicationError(502, "MOGO_AGENT_REQUEST_FAILED", "Simulated provider failure");
        }
        const auto number = std::to_string(requests.size());
        return {.id = "response-" + number, .text = "answer-" + number};
    }
};

class ExactTokenEstimator final : public TokenEstimator {
public:
    std::size_t estimate(std::span<const AgentMessage> messages) const override {
        std::size_t result = 0;
        for (const auto& message : messages) result += message.content.size();
        return result;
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

void writeFixture(const std::filesystem::path& path, const std::string& content) {
    std::filesystem::create_directories(path.parent_path());
    std::ofstream output(path, std::ios::binary | std::ios::trunc);
    output << content;
}

void testSettingsPersistenceAndRequests() {
    TemporarySettings file;
    JsonSettingsRepository repository(file.path());
    check(repository.load().api_key.empty(), "First run must have empty settings");

    FakeHttpTransport transport;
    DeepSeekResponsesProvider provider(transport);
    AgentService service(provider, repository);
    check(service.saveSettings({.api_key = " secret-key "}).api_key_configured,
          "Saved API key must be reported as configured");
    check(service.getSettings().api_key_configured,
          "Settings status must not expose the API key");

    JsonSettingsRepository reopened(file.path());
    check(reopened.load().api_key == "secret-key", "API key must survive repository reopening");
    AgentService reopened_service(provider, reopened);
    const auto response = reopened_service.createResponse(" 你好 ");
    check(response.id == "response-1" && response.text == "回答", "Responses output was not parsed");
    check(transport.request.url == "https://api.deepseek.com/responses", "Unexpected DeepSeek endpoint");
    check(transport.request.headers.at("Authorization") == "Bearer secret-key",
          "Persisted API key was not used");
    check(nlohmann::json::parse(transport.request.body) ==
              nlohmann::json{{"model", "deepseek-flash"},
                             {"input", nlohmann::json::array({
                                 {{"role", "user"}, {"content", "你好"}},
                             })},
                             {"stream", false}},
          "Unexpected Responses request body");

    service.saveSettings({.api_key = ""});
    check(repository.load().api_key.empty(), "Clearing the API key must persist");
    check(!service.getSettings().api_key_configured, "Cleared API key must update settings status");
    expectError("MOGO_AGENT_API_KEY_REQUIRED", [&] { service.createResponse("test"); });
    expectError("MOGO_AGENT_API_KEY_INVALID",
                [&] { service.saveSettings({.api_key = std::string(4'097, 'a')}); });
}

void testProviderErrors() {
    TemporarySettings file;
    JsonSettingsRepository repository(file.path());
    repository.save({.api_key = "key"});
    FakeHttpTransport transport;
    DeepSeekResponsesProvider provider(transport);
    AgentService service(provider, repository);

    expectError("MOGO_AGENT_INPUT_INVALID", [&] { service.createResponse("  "); });
    transport.response = {.status = 401, .body = R"({"error":"unauthorized"})"};
    expectError("MOGO_AGENT_REQUEST_FAILED", [&] { service.createResponse("test"); });
    transport.response = {.status = 200, .body = R"({"output":[]})"};
    expectError("MOGO_AGENT_EMPTY_RESPONSE", [&] { service.createResponse("test"); });
    transport.response.body = R"({"output":[{"content":[{"type":"output_text","text":"第一段"},{"type":"ignored","text":"忽略"},{"type":"output_text","text":"第二段"}]}]})";
    check(service.createResponse("test").text == "第一段\n\n第二段",
          "Nested output text was not joined");
    transport.fail = true;
    expectError("MOGO_AGENT_REQUEST_FAILED", [&] { service.createResponse("test"); });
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
    AgentService service(provider, repository, estimator, {
        .max_completed_turns = 3,
        .max_context_tokens = 10'000,
    });

    service.createResponse("question-1");
    service.createResponse("question-2");
    service.createResponse("question-3");
    service.createResponse("question-4");

    const auto& input = provider.requests.at(3).input;
    check(input.size() == 5, "Fourth request must contain two retained turns and current input");
    check(input.at(0).role == AgentMessageRole::user && input.at(0).content == "question-2",
          "FIFO turn limit did not evict the oldest user message");
    check(input.at(1).role == AgentMessageRole::assistant && input.at(1).content == "answer-2",
          "FIFO turn limit did not retain the paired assistant response");
    check(input.at(2).content == "question-3" && input.at(3).content == "answer-3" &&
              input.at(4).content == "question-4",
          "Retained turns were not replayed in chronological order");
}

void testConversationTokenLimit() {
    TemporarySettings file;
    JsonSettingsRepository repository(file.path());
    repository.save({.api_key = "key"});
    RecordingProvider provider;
    ExactTokenEstimator estimator;
    AgentService service(provider, repository, estimator, {
        .max_completed_turns = 50,
        .max_context_tokens = 15,
    });

    service.createResponse("1111");
    service.createResponse("22");
    service.createResponse("333");

    const auto& input = provider.requests.at(2).input;
    check(input.size() == 3, "Token budget must evict one complete oldest turn");
    check(input.at(0).content == "22" && input.at(1).content == "answer-2" &&
              input.at(2).content == "333",
          "Token budget must preserve paired turns in chronological order");

    RecordingProvider oversized_provider;
    AgentService oversized_service(oversized_provider, repository, estimator, {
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
    AgentService service(provider, repository);

    provider.fail_next = true;
    expectError("MOGO_AGENT_REQUEST_FAILED", [&] { service.createResponse("failed question"); });
    service.createResponse("next question");

    const auto& input = provider.requests.at(1).input;
    check(input.size() == 1 && input.front().content == "next question",
          "A failed request must not be committed as a completed turn");
}

}  // namespace

int main() {
    const std::vector<std::pair<std::string, std::function<void()>>> tests = {
        {"settings persistence and requests", testSettingsPersistenceAndRequests},
        {"provider errors", testProviderErrors},
        {"corrupt and future settings", testCorruptAndFutureSettings},
        {"failed settings write", testFailedWrite},
        {"conversation turn limit", testConversationTurnLimit},
        {"conversation token limit", testConversationTokenLimit},
        {"failed request is not remembered", testFailedRequestDoesNotCreateTurn},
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
