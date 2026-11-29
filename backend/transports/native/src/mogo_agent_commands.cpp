#include "commands.hpp"

#include "mogo/contracts/mogo_agent_json.hpp"

namespace mogo::native {

nlohmann::json mogoAgentCommand(mogo_agent::AgentService& service, const std::string& method,
                                const nlohmann::json& body) {
    if (method == "getSettings") {
        return contracts::mogo_agent::settingsJson<nlohmann::json>(service.getSettings());
    }
    if (method == "saveSettings") {
        return contracts::mogo_agent::settingsJson<nlohmann::json>(
            service.saveSettings(contracts::mogo_agent::settingsRequest(body)));
    }
    if (method == "createResponse") {
        return contracts::mogo_agent::responseJson<nlohmann::json>(
            service.createResponse(contracts::mogo_agent::responseInput(body)));
    }
    throw core_shared::ApplicationError(400, "FEATURE_UNAVAILABLE", "Unknown MoGo Agent operation");
}

}  // namespace mogo::native
