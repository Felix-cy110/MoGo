#pragma once

#include "mogo/mogo_agent/application/tools/tool_catalog.hpp"

#include <map>
#include <string>
#include <string_view>
#include <vector>

namespace mogo::mogo_agent {

class BundledToolCatalog final : public ToolCatalog {
public:
    BundledToolCatalog();

    [[nodiscard]] const std::vector<ToolDefinition>& nativeTools() const override;
    [[nodiscard]] std::optional<ToolDefinition> toolById(std::string_view id) const override;
    [[nodiscard]] std::optional<SkillDefinition> skillById(std::string_view id) const override;

private:
    std::vector<ToolDefinition> native_tools_;
    std::map<std::string, ToolDefinition, std::less<>> tools_by_id_;
    std::map<std::string, SkillDefinition, std::less<>> skills_by_id_;
};

}  // namespace mogo::mogo_agent
