#pragma once
#include <filesystem>
#include <memory>
#include <string>

#ifdef MOGO_FEATURE_MOGO_AGENT
#include "mogo/mogo_agent/deepseek/http_transport.hpp"
#endif

namespace mogo::native {
// Platform shells supply a private directory and serialize calls on their worker queue.
// No RN, JNI, HTTP or UI types cross this boundary.
class NativeCore final {
public:
    explicit NativeCore(const std::filesystem::path& data_directory
#ifdef MOGO_FEATURE_MOGO_AGENT
        , std::unique_ptr<mogo_agent::HttpTransport> agent_http_transport = nullptr
#endif
    );
    ~NativeCore();
    NativeCore(const NativeCore&) = delete;
    NativeCore& operator=(const NativeCore&) = delete;
    std::string execute(const std::string& method, const std::string& payload);
private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
}
