#pragma once
#include <nlohmann/json.hpp>
#include <string>
#ifdef MOGO_FEATURE_DATA_BACKUP
#include "mogo/data_backup/application/backup_service.hpp"
namespace mogo::native {
nlohmann::json backupCommand(data_backup::BackupService&, const std::string&, const nlohmann::json&);
}
#endif
#ifdef MOGO_FEATURE_PERSONAL_FINANCE
#include "mogo/personal_finance/application/finance_service.hpp"
namespace mogo::native {
nlohmann::json financeCommand(personal_finance::FinanceService&, const std::string&, const nlohmann::json&);
}
#endif
#ifdef MOGO_FEATURE_USER_PROFILE
#include "mogo/user_profile/application/profile_service.hpp"
namespace mogo::native {
nlohmann::json profileCommand(user_profile::ProfileService&, const std::string&, const nlohmann::json&);
}
#endif

#ifdef MOGO_FEATURE_INVESTMENT_MANAGEMENT
#include "mogo/investment/application/investment_service.hpp"
namespace mogo::native {
nlohmann::json investmentCommand(investment::InvestmentService&, const std::string&, const nlohmann::json&);
}
#endif

#ifdef MOGO_FEATURE_MOGO_AGENT
#include "mogo/mogo_agent/application/agent_service.hpp"
namespace mogo::native {
nlohmann::json mogoAgentCommand(mogo_agent::AgentService&, const std::string&, const nlohmann::json&);
}
#endif
