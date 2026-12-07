#pragma once

#include "mogo/mogo_agent/domain/models.hpp"

#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace mogo::mogo_agent {

struct SkillDefinition {
    std::string id;
    std::string prompt;
    std::vector<std::string> tool_ids;
};

class ToolCatalog {
public:
    virtual ~ToolCatalog() = default;
    [[nodiscard]] virtual const std::vector<ToolDefinition>& nativeTools() const = 0;
    [[nodiscard]] virtual std::optional<ToolDefinition> toolById(std::string_view id) const = 0;
    [[nodiscard]] virtual std::optional<SkillDefinition> skillById(std::string_view id) const = 0;
};

}  // namespace mogo::mogo_agent
