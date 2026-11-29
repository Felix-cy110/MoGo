#pragma once

#include <functional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace mogo::mogo_agent {

struct SseEvent {
    std::string event;
    std::string data;
};

class SseDecoder final {
public:
    using EventHandler = std::function<void(const SseEvent&)>;

    explicit SseDecoder(EventHandler handler) : handler_(std::move(handler)) {}

    void push(std::string_view chunk);
    void finish();

private:
    void consumeLine(std::string line);
    void dispatch();

    EventHandler handler_;
    std::string buffer_;
    std::string event_;
    std::vector<std::string> data_lines_;
};

}  // namespace mogo::mogo_agent
