#include "mogo/mogo_agent/prompts/bundled_prompt_loader.hpp"

#include "mogo/mogo_agent/application/prompt_composer.hpp"

#include <utility>
#include <vector>

namespace mogo::mogo_agent {

std::string loadBundledBasePrompt() {
    std::vector<PromptLayer> layers{
#include "mogo_agent_bundled_prompt_layers.inc"
    };
    return composePromptLayers(std::move(layers));
}

}  // namespace mogo::mogo_agent
