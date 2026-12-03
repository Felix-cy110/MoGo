#pragma once

#include <string>
#include <vector>

namespace mogo::mogo_agent {

struct PromptLayer {
    std::string id;
    int order{};
    std::string content;
};

[[nodiscard]] std::string composePromptLayers(std::vector<PromptLayer> layers);

}  // namespace mogo::mogo_agent
