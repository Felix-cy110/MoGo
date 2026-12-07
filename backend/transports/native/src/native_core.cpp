#include "mogo/native/native_core.hpp"
#include "mogo/core_shared/error.hpp"
#include "commands.hpp"
#ifdef MOGO_FEATURE_DATA_BACKUP
#include "mogo/data_backup/local/local_backup_service.hpp"
#endif
#ifdef MOGO_FEATURE_PERSONAL_FINANCE
#include "mogo/personal_finance/sqlite/sqlite_finance_repository.hpp"
#endif
#ifdef MOGO_FEATURE_USER_PROFILE
#include "mogo/user_profile/json/json_profile_repository.hpp"
#endif

#ifdef MOGO_FEATURE_INVESTMENT_MANAGEMENT
#include "mogo/investment/sqlite/sqlite_repository.hpp"
#endif
#ifdef MOGO_FEATURE_MOGO_AGENT
#include "mogo/mogo_agent/application/agent_service.hpp"
#include "mogo/mogo_agent/deepseek/deepseek_responses_provider.hpp"
#include "mogo/mogo_agent/deepseek/http_transport.hpp"
#include "mogo/mogo_agent/json/json_settings_repository.hpp"
#include "mogo/mogo_agent/prompts/bundled_prompt_loader.hpp"
#include "mogo/mogo_agent/sqlite/sqlite_turn_log_repository.hpp"
#include "mogo/mogo_agent/tools/bundled_tool_catalog.hpp"
#endif

namespace mogo::native {
using Json = nlohmann::json;
using core_shared::ApplicationError;
struct NativeCore::Impl {
    std::filesystem::path directory;
#ifdef MOGO_FEATURE_DATA_BACKUP
    std::unique_ptr<data_backup::LocalBackupService> backup;
#endif
#ifdef MOGO_FEATURE_INVESTMENT_MANAGEMENT
    std::unique_ptr<investment::SqliteInvestmentRepository> investment_repository;
    std::unique_ptr<investment::InvestmentService> investment;
#endif
#ifdef MOGO_FEATURE_PERSONAL_FINANCE
    std::unique_ptr<personal_finance::SqliteFinanceRepository> finance_repository;
    std::unique_ptr<personal_finance::FinanceService> finance;
#endif
#ifdef MOGO_FEATURE_USER_PROFILE
    std::unique_ptr<user_profile::JsonProfileRepository> profile_repository;
    std::unique_ptr<user_profile::ProfileService> profile;
#endif
#ifdef MOGO_FEATURE_MOGO_AGENT
    std::unique_ptr<mogo_agent::HttpTransport> agent_http_transport;
    std::unique_ptr<mogo_agent::JsonSettingsRepository> agent_settings_repository;
    std::unique_ptr<mogo_agent::SqliteTurnLogRepository> agent_log_repository;
    std::unique_ptr<mogo_agent::DeepSeekResponsesProvider> agent_provider;
    mogo_agent::BundledToolCatalog agent_tool_catalog;
    std::unique_ptr<mogo_agent::AgentService> agent;
#endif
    explicit Impl(const std::filesystem::path& data_directory
#ifdef MOGO_FEATURE_MOGO_AGENT
        , std::unique_ptr<mogo_agent::HttpTransport> transport
#endif
    ) : directory(data_directory)
#ifdef MOGO_FEATURE_MOGO_AGENT
        , agent_http_transport(std::move(transport))
#endif
    {
        if (directory.empty() || !directory.is_absolute()) {
            throw std::invalid_argument("Private absolute directory required");
        }
        std::filesystem::create_directories(directory);
        initializeFeatures();
    }

    void initializeFeatures() {
#ifdef MOGO_FEATURE_INVESTMENT_MANAGEMENT
        investment_repository = std::make_unique<investment::SqliteInvestmentRepository>((directory / "mogo.db").string());
        investment = std::make_unique<investment::InvestmentService>(*investment_repository);
#endif
#ifdef MOGO_FEATURE_PERSONAL_FINANCE
        finance_repository = std::make_unique<personal_finance::SqliteFinanceRepository>(
            (directory / "mogo.db").string());
        finance = std::make_unique<personal_finance::FinanceService>(*finance_repository);
#endif
#ifdef MOGO_FEATURE_USER_PROFILE
        profile_repository = std::make_unique<user_profile::JsonProfileRepository>(
            directory / "user-profile.json");
        profile = std::make_unique<user_profile::ProfileService>(*profile_repository);
#endif
#ifdef MOGO_FEATURE_DATA_BACKUP
        backup = std::make_unique<data_backup::LocalBackupService>(directory / "mogo.db", directory / "user-profile.json");
#endif
#ifdef MOGO_FEATURE_MOGO_AGENT
        if (agent_http_transport) {
            agent_settings_repository = std::make_unique<mogo_agent::JsonSettingsRepository>(
                directory / "mogo-agent-settings.json");
            agent_log_repository = std::make_unique<mogo_agent::SqliteTurnLogRepository>(
                (directory / "mogo.db").string());
            agent_provider = std::make_unique<mogo_agent::DeepSeekResponsesProvider>(*agent_http_transport);
            agent = std::make_unique<mogo_agent::AgentService>(
                *agent_provider, *agent_settings_repository, *agent_log_repository,
                agent_tool_catalog, mogo_agent::loadBundledBasePrompt());
        }
#endif
    }

    void reloadFeaturesAfterImport() {
#ifdef MOGO_FEATURE_INVESTMENT_MANAGEMENT
        investment.reset();
        investment_repository.reset();
#endif
#ifdef MOGO_FEATURE_PERSONAL_FINANCE
        finance.reset();
        finance_repository.reset();
#endif
#ifdef MOGO_FEATURE_USER_PROFILE
        profile.reset();
        profile_repository.reset();
#endif
#ifdef MOGO_FEATURE_MOGO_AGENT
        agent.reset();
        agent_log_repository.reset();
#endif
        initializeFeatures();
    }
    Json dispatch(const std::string& method, const Json& payload) {
        if (method == "capabilities") {
            Json features = Json::array();
#ifdef MOGO_FEATURE_INVESTMENT_MANAGEMENT
            features.push_back("investment-management");
#endif
#ifdef MOGO_FEATURE_PERSONAL_FINANCE
            features.push_back("personal-finance");
#endif
#ifdef MOGO_FEATURE_USER_PROFILE
            features.push_back("user-profile");
#endif
#ifdef MOGO_FEATURE_DATA_BACKUP
            features.push_back("data-backup");
#endif
#ifdef MOGO_FEATURE_MOGO_AGENT
            if (agent) features.push_back("mogo-agent");
#endif
            return {{"features", features}};
        }
#ifdef MOGO_FEATURE_PERSONAL_FINANCE
        if (method.starts_with("finance.")) return financeCommand(*finance, method.substr(8), payload);
#endif
#ifdef MOGO_FEATURE_USER_PROFILE
        if (method.starts_with("profile.")) return profileCommand(*profile, method.substr(8), payload);
#endif
#ifdef MOGO_FEATURE_INVESTMENT_MANAGEMENT
        if (method.starts_with("investment.")) return investmentCommand(*investment, method.substr(11), payload);
#endif
#ifdef MOGO_FEATURE_DATA_BACKUP
        if (method.starts_with("backup.")) {
            auto result = backupCommand(*backup, method.substr(7), payload);
            if (method == "backup.importData" && result.value("databaseImported", false)) reloadFeaturesAfterImport();
            return result;
        }
#endif
#ifdef MOGO_FEATURE_MOGO_AGENT
        if (method.starts_with("agent.") && agent) return mogoAgentCommand(*agent, method.substr(6), payload);
#endif
        throw ApplicationError(400, "FEATURE_UNAVAILABLE", "Unknown or disabled native operation");
    }
};
NativeCore::NativeCore(const std::filesystem::path& directory
#ifdef MOGO_FEATURE_MOGO_AGENT
    , std::unique_ptr<mogo_agent::HttpTransport> agent_http_transport
#endif
) : impl_(std::make_unique<Impl>(directory
#ifdef MOGO_FEATURE_MOGO_AGENT
    , std::move(agent_http_transport)
#endif
)) {}
NativeCore::~NativeCore() = default;
std::string NativeCore::execute(const std::string& method, const std::string& payload) {
    try {
        const auto body = Json::parse(payload);
        if (!body.is_object()) throw ApplicationError(400, "VALIDATION_ERROR", "Expected an object");
        return Json{{"ok", true}, {"data", impl_->dispatch(method, body)}}.dump();
    } catch (const ApplicationError& error) {
        return Json{{"ok", false}, {"code", error.code()}, {"status", error.httpStatus()}}.dump();
    } catch (const Json::exception&) {
        return Json{{"ok", false}, {"code", "VALIDATION_ERROR"}, {"status", 400}}.dump();
    } catch (const std::exception&) {
        return Json{{"ok", false}, {"code", "INTERNAL_ERROR"}, {"status", 500}}.dump();
    }
}
}
