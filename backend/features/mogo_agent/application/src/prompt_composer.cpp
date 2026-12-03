#include "mogo/mogo_agent/application/prompt_composer.hpp"

#include <algorithm>
#include <cctype>
#include <stdexcept>
#include <string_view>
#include <unordered_set>
#include <utility>

namespace mogo::mogo_agent {
namespace {

std::string trim(std::string value) {
    const auto visible = [](unsigned char character) { return !std::isspace(character); };
    const auto start = std::find_if(value.begin(), value.end(), visible);
    const auto end = std::find_if(value.rbegin(), value.rend(), visible).base();
    return start < end ? std::string(start, end) : std::string{};
}

}  // namespace

std::string composePromptLayers(std::vector<PromptLayer> layers) {
    std::stable_sort(layers.begin(), layers.end(), [](const auto& left, const auto& right) {
        return left.order < right.order;
    });

    std::unordered_set<std::string> ids;
    std::string result;
    for (auto& layer : layers) {
        layer.id = trim(std::move(layer.id));
        layer.content = trim(std::move(layer.content));
        if (layer.id.empty() || layer.content.empty()) {
            throw std::invalid_argument("Prompt layers require an id and content");
        }
        if (!ids.insert(layer.id).second) {
            throw std::invalid_argument("Prompt layer ids must be unique");
        }
        if (!result.empty()) result += "\n\n";
        result += "<!-- prompt-layer: " + layer.id + " -->\n" + layer.content;
    }
    if (result.empty()) throw std::invalid_argument("At least one prompt layer is required");
    return result;
}

}  // namespace mogo::mogo_agent
