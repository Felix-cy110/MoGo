#pragma once

#include "mogo/mogo_agent/application/tools/tool_catalog.hpp"

#include <optional>
#include <set>
#include <string>
#include <vector>

namespace mogo::mogo_agent {

struct ToolExecutionResult {
    std::string output_json;
    std::optional<InputRequest> input_request;
};

class ToolRuntime final {
public:
    explicit ToolRuntime(ToolCatalog& catalog) : catalog_(catalog) {}

    [[nodiscard]] std::vector<ToolDefinition> availableTools() const;
    [[nodiscard]] std::string composeInstructions(const std::string& base_instructions) const;
    ToolExecutionResult execute(const ToolCall& call);
    void clear() noexcept;

private:
    ToolExecutionResult executeMemorySearch(const std::string& arguments_json) const;
    ToolExecutionResult executeTimeNow(const std::string& arguments_json) const;
    ToolExecutionResult executeCalculator(const std::string& arguments_json) const;
    ToolExecutionResult executeSkillLoad(const std::string& arguments_json);
    ToolExecutionResult executeAskForInput(const ToolCall& call) const;

    ToolCatalog& catalog_;
    std::set<std::string> loaded_skill_ids_;
    std::set<std::string> available_regular_tool_ids_;
};

}  // namespace mogo::mogo_agent
