#include "mogo/mogo_agent/deepseek/sse_decoder.hpp"

#include <utility>

namespace mogo::mogo_agent {

void SseDecoder::push(std::string_view chunk) {
    buffer_.append(chunk);
    while (true) {
        const auto newline = buffer_.find('\n');
        if (newline == std::string::npos) return;
        std::string line = buffer_.substr(0, newline);
        buffer_.erase(0, newline + 1);
        if (!line.empty() && line.back() == '\r') line.pop_back();
        consumeLine(std::move(line));
    }
}

void SseDecoder::finish() {
    if (!buffer_.empty()) {
        std::string line = std::move(buffer_);
        buffer_.clear();
        if (!line.empty() && line.back() == '\r') line.pop_back();
        consumeLine(std::move(line));
    }
    dispatch();
}

void SseDecoder::consumeLine(std::string line) {
    if (line.empty()) {
        dispatch();
        return;
    }
    if (line.front() == ':') return;

    const auto separator = line.find(':');
    const auto field = line.substr(0, separator);
    if (field.empty()) return;
    auto value = separator == std::string::npos ? std::string{} : line.substr(separator + 1);
    if (!value.empty() && value.front() == ' ') value.erase(value.begin());

    if (field == "event") {
        event_ = std::move(value);
    } else if (field == "data") {
        data_lines_.push_back(std::move(value));
    }
}

void SseDecoder::dispatch() {
    if (event_.empty() && data_lines_.empty()) return;
    if (handler_) {
        SseEvent event{
            .event = event_.empty() ? "message" : std::move(event_),
            .data = {},
        };
        for (std::size_t index = 0; index < data_lines_.size(); ++index) {
            if (index > 0) event.data.push_back('\n');
            event.data += data_lines_.at(index);
        }
        handler_(event);
    }
    event_.clear();
    data_lines_.clear();
}

}  // namespace mogo::mogo_agent
