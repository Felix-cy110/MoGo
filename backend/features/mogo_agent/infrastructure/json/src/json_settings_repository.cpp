#include "mogo/mogo_agent/json/json_settings_repository.hpp"

#include "mogo/core_shared/error.hpp"

#include <nlohmann/json.hpp>

#include <fstream>
#include <system_error>
#include <utility>

namespace mogo::mogo_agent {
namespace {

using Json = nlohmann::json;
using core_shared::ApplicationError;

AgentSettings readSettings(const std::filesystem::path& path) {
    if (!std::filesystem::exists(path)) return {};
    std::ifstream input(path, std::ios::binary);
    if (!input) throw std::runtime_error("Cannot open Agent settings");
    const auto body = Json::parse(input);
    if (!body.is_object() || !body.contains("schemaVersion") ||
        !body.at("schemaVersion").is_number_integer() || !body.contains("apiKey") ||
        !body.at("apiKey").is_string()) {
        throw std::runtime_error("Invalid Agent settings format");
    }
    if (body.at("schemaVersion") != 1) {
        throw ApplicationError(500, "MOGO_AGENT_SETTINGS_VERSION_UNSUPPORTED",
                               "Unsupported Agent settings version");
    }
    return {.api_key = body.at("apiKey").get<std::string>()};
}

}  // namespace

JsonSettingsRepository::JsonSettingsRepository(std::filesystem::path path) : path_(std::move(path)) {}

AgentSettings JsonSettingsRepository::load() {
    const std::lock_guard lock(mutex_);
    try {
        return readSettings(path_);
    } catch (const ApplicationError&) {
        throw;
    } catch (const std::exception&) {
        throw ApplicationError(500, "MOGO_AGENT_SETTINGS_READ_FAILED",
                               "Unable to read local Agent settings");
    }
}

void JsonSettingsRepository::save(const AgentSettings& settings) {
    const std::lock_guard lock(mutex_);
    const std::filesystem::path temporary = path_.string() + ".tmp";
    try {
        // Preserve corrupt or newer-version files so a failed read cannot erase user data.
        readSettings(path_);
        if (!path_.parent_path().empty()) std::filesystem::create_directories(path_.parent_path());
        {
            std::ofstream output(temporary, std::ios::binary | std::ios::trunc);
            if (!output) throw std::runtime_error("Cannot create temporary Agent settings");
            std::filesystem::permissions(
                temporary,
                std::filesystem::perms::owner_read | std::filesystem::perms::owner_write,
                std::filesystem::perm_options::replace);
            output << Json{{"schemaVersion", 1}, {"apiKey", settings.api_key}}.dump(2) << '\n';
            output.flush();
            if (!output) throw std::runtime_error("Cannot write Agent settings");
            output.close();
            if (!output) throw std::runtime_error("Cannot close Agent settings");
        }
        std::filesystem::rename(temporary, path_);
    } catch (const ApplicationError&) {
        throw;
    } catch (const std::exception&) {
        std::error_code ignored;
        std::filesystem::remove(temporary, ignored);
        throw ApplicationError(500, "MOGO_AGENT_SETTINGS_WRITE_FAILED",
                               "Unable to save local Agent settings");
    }
}

}  // namespace mogo::mogo_agent
