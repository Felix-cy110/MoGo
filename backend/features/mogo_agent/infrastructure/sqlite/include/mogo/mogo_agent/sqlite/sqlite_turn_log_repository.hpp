#pragma once

#include "mogo/core_shared/sqlite_database.hpp"
#include "mogo/mogo_agent/application/turn_log_repository.hpp"

#include <condition_variable>
#include <cstdint>
#include <deque>
#include <exception>
#include <mutex>
#include <string>
#include <thread>

namespace mogo::mogo_agent {

class SqliteTurnLogRepository final : public TurnLogRepository {
public:
    explicit SqliteTurnLogRepository(const std::string& path);
    ~SqliteTurnLogRepository() override;

    void appendAsync(AgentTurnLogDraft draft) override;
    void resetConversationContext() override;
    std::vector<ConversationTurn> listRecentCompletedTurns(std::size_t limit) override;
    std::vector<AgentTurnLog> listByDate(const std::string& date) override;
    AgentTurnPage listPage(std::optional<std::int64_t> before_id,
                           std::size_t page_size) override;

private:
    struct QueuedLog {
        std::uint64_t sequence{};
        AgentTurnLogDraft draft;
        std::string created_at;
        std::string log_date;
    };

    struct WriteFailure {
        std::uint64_t sequence{};
        std::exception_ptr error;
    };

    void runWriter();
    void appendNow(const QueuedLog& queued);
    void waitForPendingWrites();

    core_shared::SqliteDatabase database_;
    std::mutex database_mutex_;
    std::mutex queue_mutex_;
    std::condition_variable queue_changed_;
    std::condition_variable queue_drained_;
    std::deque<QueuedLog> pending_;
    std::deque<WriteFailure> write_failures_;
    std::uint64_t enqueued_sequence_{};
    std::uint64_t completed_sequence_{};
    bool stopping_{};
    std::thread writer_;
};

}  // namespace mogo::mogo_agent
