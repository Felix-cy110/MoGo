#include "mogo/mogo_agent/tools/bundled_tool_catalog.hpp"

#include <nlohmann/json.hpp>

#include <regex>
#include <set>
#include <stdexcept>
#include <string>
#include <utility>

namespace mogo::mogo_agent {
namespace {

using Json = nlohmann::json;

struct BundledTextResource {
    const char* path;
    const char* content;
};

const BundledTextResource native_tool_resources[] = {
#include "mogo_agent_bundled_native_tools.inc"
};

const BundledTextResource regular_tool_resources[] = {
#include "mogo_agent_bundled_regular_tools.inc"
};

struct BundledSkillResource {
    const char* directory;
    const char* definition;
    const char* prompt;
};

const BundledSkillResource skill_resources[] = {
#include "mogo_agent_bundled_skills.inc"
};

constexpr const char* skill_tool_registry =
#include "mogo_agent_bundled_skill_tool_registry.inc"
;

ToolDefinition parseTool(const BundledTextResource& resource, ToolKind expected_kind) {
    const auto body = Json::parse(resource.content);
    if (!body.is_object() || !body.contains("id") || !body.at("id").is_string() ||
        !body.contains("providerName") || !body.at("providerName").is_string() ||
        !body.contains("version") || !body.at("version").is_number_integer() ||
        body.at("version").get<int>() < 1 ||
        !body.contains("description") || !body.at("description").is_string() ||
        !body.contains("inputSchema") || !body.at("inputSchema").is_object() ||
        !body.contains("outputSchema") || !body.at("outputSchema").is_object()) {
        throw std::runtime_error(std::string("Invalid bundled Tool definition: ") + resource.path);
    }
    const auto kind = body.value("kind", "");
    const auto expected = expected_kind == ToolKind::native ? "native" : "regular";
    if (kind != expected) {
        throw std::runtime_error(std::string("Bundled Tool kind mismatch: ") + resource.path);
    }
    static const std::regex tool_id_pattern("^[a-z][a-z0-9_]*$");
    static const std::regex provider_name_pattern("^[A-Za-z0-9_-]+$");
    auto result = ToolDefinition{
        .id = body.at("id").get<std::string>(),
        .provider_name = body.at("providerName").get<std::string>(),
        .kind = expected_kind,
        .description = body.at("description").get<std::string>(),
        .input_schema_json = body.at("inputSchema").dump(),
    };
    if (!std::regex_match(result.id, tool_id_pattern) || result.provider_name.empty() ||
        !std::regex_match(result.provider_name, provider_name_pattern)) {
        throw std::runtime_error(std::string("Invalid bundled Tool ID or Provider name: ") + resource.path);
    }
    return result;
}

}  // namespace

BundledToolCatalog::BundledToolCatalog() {
    std::set<std::string> provider_names;
    const auto add_tool = [&](const BundledTextResource& resource, ToolKind kind) {
        auto tool = parseTool(resource, kind);
        if (tools_by_id_.contains(tool.id) || !provider_names.insert(tool.provider_name).second) {
            throw std::runtime_error(std::string("Duplicate bundled Tool identity: ") + resource.path);
        }
        if (kind == ToolKind::native) native_tools_.push_back(tool);
        tools_by_id_.emplace(tool.id, std::move(tool));
    };
    for (const auto& resource : native_tool_resources) add_tool(resource, ToolKind::native);
    for (const auto& resource : regular_tool_resources) add_tool(resource, ToolKind::regular);

    for (const auto& resource : skill_resources) {
        const auto body = Json::parse(resource.definition);
        if (!body.is_object() || !body.contains("id") || !body.at("id").is_string()) {
            throw std::runtime_error(std::string("Invalid bundled Skill definition: ") + resource.directory);
        }
        SkillDefinition skill{
            .id = body.at("id").get<std::string>(),
            .prompt = resource.prompt,
        };
        if (skill.id.empty() || skills_by_id_.contains(skill.id)) {
            throw std::runtime_error(std::string("Duplicate bundled Skill identity: ") + resource.directory);
        }
        skills_by_id_.emplace(skill.id, std::move(skill));
    }

    const auto registry = Json::parse(skill_tool_registry);
    if (!registry.is_object() || !registry.contains("bindings") ||
        !registry.at("bindings").is_array()) {
        throw std::runtime_error("Invalid bundled Skill-Tool registry");
    }
    std::set<std::string> regular_tools_with_binding;
    for (const auto& binding : registry.at("bindings")) {
        if (!binding.is_object() || !binding.contains("skillId") ||
            !binding.at("skillId").is_string() || !binding.contains("toolIds") ||
            !binding.at("toolIds").is_array()) {
            throw std::runtime_error("Invalid bundled Skill-Tool binding");
        }
        const auto skill_id = binding.at("skillId").get<std::string>();
        const auto skill = skills_by_id_.find(skill_id);
        if (skill == skills_by_id_.end()) {
            throw std::runtime_error("Skill-Tool binding references an unknown Skill");
        }
        std::set<std::string> binding_tool_ids;
        for (const auto& value : binding.at("toolIds")) {
            if (!value.is_string()) throw std::runtime_error("Skill-Tool binding contains an invalid Tool ID");
            const auto tool_id = value.get<std::string>();
            const auto tool = tools_by_id_.find(tool_id);
            if (tool == tools_by_id_.end() || tool->second.kind != ToolKind::regular) {
                throw std::runtime_error("Skill-Tool binding references an unknown regular Tool");
            }
            if (!binding_tool_ids.insert(tool_id).second) {
                throw std::runtime_error("Skill-Tool binding contains a duplicate Tool ID");
            }
            regular_tools_with_binding.insert(tool_id);
            skill->second.tool_ids.push_back(tool_id);
        }
    }
    for (const auto& [tool_id, tool] : tools_by_id_) {
        if (tool.kind == ToolKind::regular && !regular_tools_with_binding.contains(tool_id)) {
            throw std::runtime_error("Regular Tool has no Skill binding: " + tool_id);
        }
    }
}

const std::vector<ToolDefinition>& BundledToolCatalog::nativeTools() const {
    return native_tools_;
}

std::optional<ToolDefinition> BundledToolCatalog::toolById(std::string_view id) const {
    const auto found = tools_by_id_.find(id);
    return found == tools_by_id_.end() ? std::nullopt : std::optional<ToolDefinition>(found->second);
}

std::optional<SkillDefinition> BundledToolCatalog::skillById(std::string_view id) const {
    const auto found = skills_by_id_.find(id);
    return found == skills_by_id_.end() ? std::nullopt : std::optional<SkillDefinition>(found->second);
}

}  // namespace mogo::mogo_agent
