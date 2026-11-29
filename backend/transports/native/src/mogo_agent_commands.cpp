#include "commands.hpp"

#include "mogo/contracts/mogo_agent_json.hpp"

namespace mogo::native {

nlohmann::json mogoAgentCommand(mogo_agent::AgentService& service, const std::string& method,
                                const nlohmann::json& body) {
    if (method == "createResponse") {
        return contracts::mogo_agent::responseJson<nlohmann::json>(
            service.createResponse(contracts::mogo_agent::responseRequest(body)));
    }
    throw core_shared::ApplicationError(400, "FEATURE_UNAVAILABLE", "Unknown MoGo Agent operation");
}

}  // namespace mogo::native
