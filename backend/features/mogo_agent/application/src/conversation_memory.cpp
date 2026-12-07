#include "mogo/mogo_agent/application/conversation_memory.hpp"

#include "mogo/core_shared/error.hpp"

#include <stdexcept>
#include <utility>

namespace mogo::mogo_agent {

ConversationMemory::ConversationMemory(TokenEstimator& token_estimator, ConversationLimits limits)
    : token_estimator_(token_estimator), limits_(limits) {
    if (limits_.max_completed_turns == 0 || limits_.max_context_tokens == 0) {
        throw std::invalid_argument("Conversation limits must be greater than zero");
    }
}

void ConversationMemory::restore(std::vector<ConversationTurn> turns) {
    turns_.clear();
    const auto first = turns.size() > limits_.max_completed_turns
        ? turns.size() - limits_.max_completed_turns
        : 0;
    for (auto index = first; index < turns.size(); ++index) {
        turns_.push_back(std::move(turns[index]));
    }
}

std::vector<AgentMessage> ConversationMemory::prepare(std::string current_input) {
    while (turns_.size() >= limits_.max_completed_turns) turns_.pop_front();

    auto messages = assemble(current_input);
    while (token_estimator_.estimate(messages) >= limits_.max_context_tokens && !turns_.empty()) {
        turns_.pop_front();
        messages = assemble(current_input);
    }
    if (token_estimator_.estimate(messages) >= limits_.max_context_tokens) {
        throw core_shared::ApplicationError(
            400, "MOGO_AGENT_CONTEXT_TOO_LARGE", "Agent context is too large");
    }
    return messages;
}

std::vector<ProviderInputItem> ConversationMemory::orderedInput(
    const std::string& current_input) const {
    std::vector<ProviderInputItem> items;
    for (const auto& turn : turns_) {
        items.push_back({.kind = ProviderInputItemKind::message, .message = turn.user_message});
        for (const auto& item_json : turn.provider_context_items_json) {
            items.push_back({
                .kind = ProviderInputItemKind::raw_json,
                .raw_json = item_json,
            });
        }
        items.push_back({.kind = ProviderInputItemKind::message, .message = turn.assistant_message});
    }
    items.push_back({
        .kind = ProviderInputItemKind::message,
        .message = {.role = AgentMessageRole::user, .content = current_input},
    });
    return items;
}

void ConversationMemory::record(
    std::string user_input, const AgentResponse& response,
    std::vector<std::string> provider_context_items_json) {
    turns_.push_back({
        .user_message = {.role = AgentMessageRole::user, .content = std::move(user_input)},
        .provider_context_items_json = std::move(provider_context_items_json),
        .assistant_message = {.role = AgentMessageRole::assistant, .content = response.text},
    });
    while (turns_.size() > limits_.max_completed_turns) turns_.pop_front();
}

void ConversationMemory::clear() noexcept {
    turns_.clear();
}

std::vector<AgentMessage> ConversationMemory::assemble(const std::string& current_input) const {
    std::vector<AgentMessage> messages;
    messages.reserve(turns_.size() * 3 + 1);
    for (const auto& turn : turns_) {
        messages.push_back(turn.user_message);
        for (const auto& item_json : turn.provider_context_items_json) {
            messages.push_back({.role = AgentMessageRole::assistant, .content = item_json});
        }
        messages.push_back(turn.assistant_message);
    }
    messages.push_back({.role = AgentMessageRole::user, .content = current_input});
    return messages;
}

}  // namespace mogo::mogo_agent
