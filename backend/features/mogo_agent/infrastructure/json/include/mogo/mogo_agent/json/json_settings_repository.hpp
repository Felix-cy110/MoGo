#pragma once

#include "mogo/mogo_agent/application/settings_repository.hpp"

#include <filesystem>
#include <mutex>

namespace mogo::mogo_agent {

class JsonSettingsRepository final : public SettingsRepository {
public:
    explicit JsonSettingsRepository(std::filesystem::path path);
    [[nodiscard]] AgentSettings load() override;
    void save(const AgentSettings& settings) override;

private:
    std::filesystem::path path_;
    std::mutex mutex_;
};

}  // namespace mogo::mogo_agent
