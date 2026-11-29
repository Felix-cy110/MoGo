#pragma once

#include "hv/HttpService.h"
#include "mogo/mogo_agent/application/agent_service.hpp"

namespace mogo::http {

class MoGoAgentHttpRoutes final {
public:
    explicit MoGoAgentHttpRoutes(mogo_agent::AgentService& service) : service_(service) {}
    void registerRoutes(hv::HttpService& router);

private:
    mogo_agent::AgentService& service_;
};

}  // namespace mogo::http
