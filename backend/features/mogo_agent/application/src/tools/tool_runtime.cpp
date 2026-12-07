#include "mogo/mogo_agent/application/tools/tool_runtime.hpp"

#include "mogo/core_shared/error.hpp"
#include "mogo/mogo_agent/application/tools/safe_calculator.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <chrono>
#include <ctime>
#include <iomanip>
#include <set>
#include <sstream>
#include <string_view>

namespace mogo::mogo_agent {
namespace {

using Json = nlohmann::json;
using core_shared::ApplicationError;

Json parseArguments(const std::string& arguments_json) {
    const auto arguments = Json::parse(arguments_json, nullptr, false);
    if (!arguments.is_object()) {
        throw ApplicationError(400, "TOOL_ARGUMENTS_INVALID", "Tool arguments must be an object");
    }
    return arguments;
}

void requireOnlyKeys(const Json& arguments, std::initializer_list<std::string_view> keys) {
    for (const auto& [key, value] : arguments.items()) {
        (void)value;
        if (std::none_of(keys.begin(), keys.end(), [&](std::string_view allowed) {
                return key == allowed;
            })) {
            throw ApplicationError(400, "TOOL_ARGUMENTS_INVALID", "Tool arguments contain unknown fields");
        }
    }
}

std::string requiredString(const Json& arguments, const char* key, std::size_t max_length) {
    if (!arguments.contains(key) || !arguments.at(key).is_string()) {
        throw ApplicationError(400, "TOOL_ARGUMENTS_INVALID", "A required string argument is missing");
    }
    auto value = arguments.at(key).get<std::string>();
    if (value.empty() || value.size() > max_length) {
        throw ApplicationError(400, "TOOL_ARGUMENTS_INVALID", "A string argument is empty or too large");
    }
    return value;
}

std::tm localTime(std::time_t value) {
    std::tm result{};
#if defined(_WIN32)
    localtime_s(&result, &value);
#else
    localtime_r(&value, &result);
#endif
    return result;
}

std::tm utcTime(std::time_t value) {
    std::tm result{};
#if defined(_WIN32)
    gmtime_s(&result, &value);
#else
    gmtime_r(&value, &result);
#endif
    return result;
}

std::string formatTime(const std::tm& value, const char* format) {
    std::ostringstream output;
    output << std::put_time(&value, format);
    return output.str();
}

std::string timezoneOffset(const std::tm& local) {
    auto compact = formatTime(local, "%z");
    if (compact.size() == 5 && (compact.front() == '+' || compact.front() == '-')) {
        compact.insert(3, ":");
        return compact;
    }
    return "+00:00";
}

std::string toolErrorJson(std::string code, std::string message) {
    return Json{{"ok", false}, {"error", {{"code", std::move(code)}, {"message", std::move(message)}}}}.dump();
}

}  // namespace

std::vector<ToolDefinition> ToolRuntime::availableTools() const {
    auto tools = catalog_.nativeTools();
    for (const auto& tool_id : available_regular_tool_ids_) {
        if (auto tool = catalog_.toolById(tool_id)) tools.push_back(std::move(*tool));
    }
    return tools;
}

std::string ToolRuntime::composeInstructions(const std::string& base_instructions) const {
    auto result = base_instructions;
    for (const auto& skill_id : loaded_skill_ids_) {
        const auto skill = catalog_.skillById(skill_id);
        if (!skill || skill->prompt.empty()) continue;
        if (!result.empty()) result += "\n\n";
        result += "<!-- prompt-layer: skill-" + skill->id + " -->\n" + skill->prompt;
    }
    return result;
}

ToolExecutionResult ToolRuntime::execute(const ToolCall& call) {
    try {
        const auto tools = availableTools();
        const auto match = std::find_if(tools.begin(), tools.end(), [&](const ToolDefinition& tool) {
            return tool.provider_name == call.provider_name;
        });
        if (match == tools.end()) {
            return {.output_json = toolErrorJson("TOOL_NOT_AVAILABLE", "Tool is not available in the current runtime")};
        }
        if (match->kind == ToolKind::regular) {
            return {.output_json = toolErrorJson("TOOL_NOT_IMPLEMENTED", "Regular tool execution is not implemented")};
        }
        if (match->id == "memory_search") return executeMemorySearch(call.arguments_json);
        if (match->id == "time_now") return executeTimeNow(call.arguments_json);
        if (match->id == "calc_eval") return executeCalculator(call.arguments_json);
        if (match->id == "skill_load") return executeSkillLoad(call.arguments_json);
        if (match->id == "ask_for_input") return executeAskForInput(call);
        return {.output_json = toolErrorJson("TOOL_NOT_IMPLEMENTED", "Native tool is not implemented")};
    } catch (const ApplicationError& error) {
        return {.output_json = toolErrorJson(error.code(), error.what())};
    } catch (const std::exception&) {
        return {.output_json = toolErrorJson("TOOL_EXECUTION_FAILED", "Tool execution failed")};
    }
}

void ToolRuntime::clear() noexcept {
    loaded_skill_ids_.clear();
    available_regular_tool_ids_.clear();
}

ToolExecutionResult ToolRuntime::executeMemorySearch(const std::string& arguments_json) const {
    const auto arguments = parseArguments(arguments_json);
    requireOnlyKeys(arguments, {"query", "limit"});
    (void)requiredString(arguments, "query", 2'000);
    if (!arguments.contains("limit") || !arguments.at("limit").is_number_integer() ||
        arguments.at("limit").get<int>() < 1 || arguments.at("limit").get<int>() > 20) {
        throw ApplicationError(400, "TOOL_ARGUMENTS_INVALID", "Memory search limit must be between 1 and 20");
    }
    return {.output_json = Json{{"available", false}, {"code", "MEMORY_NOT_READY"}, {"results", Json::array()}}.dump()};
}

ToolExecutionResult ToolRuntime::executeTimeNow(const std::string& arguments_json) const {
    const auto arguments = parseArguments(arguments_json);
    requireOnlyKeys(arguments, {});
    const auto now = std::chrono::system_clock::now();
    const auto milliseconds = std::chrono::duration_cast<std::chrono::milliseconds>(
        now.time_since_epoch()).count();
    const auto time = std::chrono::system_clock::to_time_t(now);
    const auto local = localTime(time);
    const auto utc = utcTime(time);
    const auto offset = timezoneOffset(local);
    return {.output_json = Json{
        {"localDateTime", formatTime(local, "%Y-%m-%dT%H:%M:%S") + offset},
        {"utcDateTime", formatTime(utc, "%Y-%m-%dT%H:%M:%SZ")},
        {"timezoneOffset", offset},
        {"unixTimeMilliseconds", milliseconds},
    }.dump()};
}

ToolExecutionResult ToolRuntime::executeCalculator(const std::string& arguments_json) const {
    const auto arguments = parseArguments(arguments_json);
    requireOnlyKeys(arguments, {"expression"});
    const auto expression = requiredString(arguments, "expression", 1'000);
    return {.output_json = Json{
        {"expression", expression},
        {"result", evaluateArithmeticExpression(expression)},
    }.dump()};
}

ToolExecutionResult ToolRuntime::executeSkillLoad(const std::string& arguments_json) {
    const auto arguments = parseArguments(arguments_json);
    requireOnlyKeys(arguments, {"skillIds"});
    if (!arguments.contains("skillIds") || !arguments.at("skillIds").is_array() ||
        arguments.at("skillIds").empty() || arguments.at("skillIds").size() > 16) {
        throw ApplicationError(400, "TOOL_ARGUMENTS_INVALID", "skillIds must contain between 1 and 16 items");
    }

    std::vector<SkillDefinition> skills;
    std::set<std::string> requested;
    for (const auto& value : arguments.at("skillIds")) {
        if (!value.is_string()) {
            throw ApplicationError(400, "TOOL_ARGUMENTS_INVALID", "Every skill ID must be a string");
        }
        const auto skill_id = value.get<std::string>();
        if (skill_id.empty() || skill_id.size() > 128 || !requested.insert(skill_id).second) {
            throw ApplicationError(400, "TOOL_ARGUMENTS_INVALID", "Skill IDs must be unique and non-empty");
        }
        const auto skill = catalog_.skillById(skill_id);
        if (!skill) {
            return {.output_json = toolErrorJson("SKILL_NOT_FOUND", "Requested skill does not exist")};
        }
        skills.push_back(*skill);
    }

    auto loaded = Json::array();
    auto already_loaded = Json::array();
    std::set<std::string> exposed_tool_ids;
    for (const auto& skill : skills) {
        if (loaded_skill_ids_.contains(skill.id)) {
            already_loaded.push_back(skill.id);
        } else {
            loaded_skill_ids_.insert(skill.id);
            loaded.push_back(skill.id);
        }
        for (const auto& tool_id : skill.tool_ids) {
            const auto tool = catalog_.toolById(tool_id);
            if (!tool || tool->kind != ToolKind::regular) continue;
            available_regular_tool_ids_.insert(tool_id);
            exposed_tool_ids.insert(tool_id);
        }
    }
    return {.output_json = Json{
        {"loadedSkillIds", std::move(loaded)},
        {"alreadyLoadedSkillIds", std::move(already_loaded)},
        {"toolIds", exposed_tool_ids},
    }.dump()};
}

ToolExecutionResult ToolRuntime::executeAskForInput(const ToolCall& call) const {
    const auto arguments = parseArguments(call.arguments_json);
    requireOnlyKeys(arguments, {"question", "options"});
    InputRequest request{
        .id = "input_" + call.call_id,
        .question = requiredString(arguments, "question", 1'000),
    };
    if (!arguments.contains("options") || !arguments.at("options").is_array() ||
        arguments.at("options").empty() || arguments.at("options").size() > 8) {
        throw ApplicationError(400, "TOOL_ARGUMENTS_INVALID", "Options must contain between 1 and 8 items");
    }
    std::set<std::string> option_ids;
    for (const auto& option : arguments.at("options")) {
        if (!option.is_object()) {
            throw ApplicationError(400, "TOOL_ARGUMENTS_INVALID", "Every option must be an object");
        }
        requireOnlyKeys(option, {"id", "label"});
        auto id = requiredString(option, "id", 64);
        auto label = requiredString(option, "label", 200);
        if (!option_ids.insert(id).second) {
            throw ApplicationError(400, "TOOL_ARGUMENTS_INVALID", "Option IDs must be unique");
        }
        request.options.push_back({.id = std::move(id), .label = std::move(label)});
    }
    return {.input_request = std::move(request)};
}

}  // namespace mogo::mogo_agent
