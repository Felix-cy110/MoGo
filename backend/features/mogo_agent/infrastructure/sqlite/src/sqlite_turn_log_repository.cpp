#include "mogo/mogo_agent/sqlite/sqlite_turn_log_repository.hpp"

#include "migration.hpp"
#include "mogo/core_shared/sqlite_statement.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <chrono>
#include <cmath>
#include <ctime>
#include <iomanip>
#include <limits>
#include <sstream>
#include <stdexcept>
#include <utility>

namespace mogo::mogo_agent {
namespace {

struct LogTimestamp {
    std::string utc;
    std::string local_date;
};

LogTimestamp currentTimestamp() {
    const auto now = std::chrono::system_clock::now();
    const auto time = std::chrono::system_clock::to_time_t(now);
    std::tm utc{};
    std::tm local{};
#if defined(_WIN32)
    gmtime_s(&utc, &time);
    localtime_s(&local, &time);
#else
    gmtime_r(&time, &utc);
    localtime_r(&time, &local);
#endif
    const auto milliseconds = std::chrono::duration_cast<std::chrono::milliseconds>(
                                  now.time_since_epoch()) %
        std::chrono::seconds(1);
    std::ostringstream utc_output;
    utc_output << std::put_time(&utc, "%Y-%m-%dT%H:%M:%S") << '.' << std::setw(3)
               << std::setfill('0') << milliseconds.count() << 'Z';
    std::ostringstream date_output;
    date_output << std::put_time(&local, "%Y-%m-%d");
    return {.utc = utc_output.str(), .local_date = date_output.str()};
}

std::string statusValue(AgentTurnLogStatus status) {
    return status == AgentTurnLogStatus::completed ? "completed" : "failed";
}

AgentTurnLogStatus readStatus(const std::string& status) {
    if (status == "completed") return AgentTurnLogStatus::completed;
    if (status == "failed") return AgentTurnLogStatus::failed;
    throw std::runtime_error("Invalid MoGo Agent turn log status");
}

void bindOptional(core_shared::Statement& statement, int index,
                  const std::optional<std::string>& value) {
    if (value) statement.bind(index, *value);
    else statement.bindNull(index);
}

void migrateSchema(core_shared::SqliteDatabase& database) {
    database.execute("BEGIN IMMEDIATE");
    try {
        database.execute(turnLogSchema);
        bool has_ttft = false;
        bool has_ttlt = false;
        bool has_cache_hit_rate = false;
        bool has_provider_context = false;
        {
            core_shared::Statement columns(
                database.handle(), "PRAGMA table_info(mogo_agent_provider_turn_logs)");
            while (columns.row()) {
                if (columns.text(1) == "ttft_ms") has_ttft = true;
                if (columns.text(1) == "ttlt_ms") has_ttlt = true;
                if (columns.text(1) == "cache_hit_rate") has_cache_hit_rate = true;
            }
        }
        {
            core_shared::Statement columns(
                database.handle(), "PRAGMA table_info(mogo_agent_turn_logs)");
            while (columns.row()) {
                if (columns.text(1) == "provider_context_json") has_provider_context = true;
            }
        }
        if (!has_ttft) database.execute(addProviderTtftMigration);
        if (!has_ttlt) database.execute(addProviderTtltMigration);
        if (!has_cache_hit_rate) database.execute(addProviderCacheHitRateMigration);
        if (!has_provider_context) database.execute(addProviderContextMigration);
        database.execute("COMMIT");
    } catch (...) {
        try {
            database.execute("ROLLBACK");
        } catch (...) {
            // Keep the original migration error.
        }
        throw;
    }
}

void bindPerformance(core_shared::Statement& statement, int ttft_index, int ttlt_index,
                     int cache_hit_rate_index,
                     const std::optional<ProviderPerformance>& performance) {
    if (!performance || !performance->time_cost) {
        statement.bindNull(ttft_index);
        statement.bindNull(ttlt_index);
    } else {
        const auto& time_cost = *performance->time_cost;
        if (time_cost.ttft_ms < 0 || time_cost.ttlt_ms < time_cost.ttft_ms) {
            throw std::invalid_argument("Invalid MoGo Agent Provider time cost metrics");
        }
        statement.bind(ttft_index, time_cost.ttft_ms);
        statement.bind(ttlt_index, time_cost.ttlt_ms);
    }

    if (!performance || !performance->kv_cache) {
        statement.bindNull(cache_hit_rate_index);
        return;
    }
    const auto cache_hit_rate = performance->kv_cache->cache_hit_rate;
    if (!std::isfinite(cache_hit_rate) || cache_hit_rate < 0.0 || cache_hit_rate > 1.0) {
        throw std::invalid_argument("Invalid MoGo Agent Provider cache hit rate");
    }
    statement.bind(cache_hit_rate_index, cache_hit_rate);
}

}  // namespace

SqliteTurnLogRepository::SqliteTurnLogRepository(const std::string& path) : database_(path) {
    migrateSchema(database_);
    writer_ = std::thread([this] { runWriter(); });
}

SqliteTurnLogRepository::~SqliteTurnLogRepository() {
    {
        std::lock_guard lock(queue_mutex_);
        stopping_ = true;
    }
    queue_changed_.notify_one();
    if (writer_.joinable()) writer_.join();
}

void SqliteTurnLogRepository::appendAsync(AgentTurnLogDraft draft) {
    {
        std::lock_guard lock(queue_mutex_);
        if (stopping_) throw std::runtime_error("MoGo Agent turn log repository is stopping");
        const auto timestamp = currentTimestamp();
        pending_.push_back({
            .sequence = ++enqueued_sequence_,
            .draft = std::move(draft),
            .created_at = timestamp.utc,
            .log_date = timestamp.local_date,
        });
    }
    queue_changed_.notify_one();
}

void SqliteTurnLogRepository::runWriter() {
    while (true) {
        QueuedLog queued;
        {
            std::unique_lock lock(queue_mutex_);
            queue_changed_.wait(lock, [this] { return stopping_ || !pending_.empty(); });
            if (pending_.empty() && stopping_) return;
            queued = std::move(pending_.front());
            pending_.pop_front();
        }

        try {
            appendNow(queued);
        } catch (...) {
            std::lock_guard lock(queue_mutex_);
            write_failures_.push_back({
                .sequence = queued.sequence,
                .error = std::current_exception(),
            });
        }

        {
            std::lock_guard lock(queue_mutex_);
            completed_sequence_ = queued.sequence;
            queue_drained_.notify_all();
        }
    }
}

void SqliteTurnLogRepository::appendNow(const QueuedLog& queued) {
    std::lock_guard lock(database_mutex_);
    const auto& draft = queued.draft;
    database_.execute("BEGIN IMMEDIATE");
    try {
        core_shared::Statement insert_turn(database_.handle(), R"SQL(
INSERT INTO mogo_agent_turn_logs
    (input, output, response_id, status, error_code, provider_context_json,
     created_at, log_date)
VALUES (?, ?, ?, ?, ?, ?, ?, ?)
)SQL");
        insert_turn.bind(1, draft.input);
        insert_turn.bind(2, draft.output);
        bindOptional(insert_turn, 3, draft.response_id);
        insert_turn.bind(4, statusValue(draft.status));
        bindOptional(insert_turn, 5, draft.error_code);
        insert_turn.bind(6, nlohmann::json(draft.provider_context_items_json).dump());
        insert_turn.bind(7, queued.created_at);
        insert_turn.bind(8, queued.log_date);
        insert_turn.execute();

        const auto id = sqlite3_last_insert_rowid(database_.handle());
        for (std::size_t index = 0; index < draft.provider_turns.size(); ++index) {
            core_shared::Statement insert_provider_turn(database_.handle(), R"SQL(
INSERT INTO mogo_agent_provider_turn_logs
    (agent_turn_id, sequence_number, request_json, response_json,
     ttft_ms, ttlt_ms, cache_hit_rate)
VALUES (?, ?, ?, ?, ?, ?, ?)
)SQL");
            insert_provider_turn.bind(1, static_cast<std::int64_t>(id));
            insert_provider_turn.bind(2, static_cast<std::int64_t>(index));
            insert_provider_turn.bind(3, draft.provider_turns[index].request_json);
            insert_provider_turn.bind(4, draft.provider_turns[index].response_json);
            bindPerformance(insert_provider_turn, 5, 6, 7,
                            draft.provider_turns[index].performance);
            insert_provider_turn.execute();
        }
        database_.execute("COMMIT");
    } catch (...) {
        try {
            database_.execute("ROLLBACK");
        } catch (...) {
            // Keep the original persistence error.
        }
        throw;
    }
}

void SqliteTurnLogRepository::waitForPendingWrites() {
    std::unique_lock lock(queue_mutex_);
    const auto target_sequence = enqueued_sequence_;
    queue_drained_.wait(lock, [this, target_sequence] {
        return completed_sequence_ >= target_sequence;
    });
    const auto failure = std::find_if(
        write_failures_.begin(), write_failures_.end(),
        [target_sequence](const WriteFailure& item) { return item.sequence <= target_sequence; });
    if (failure != write_failures_.end()) {
        auto error = failure->error;
        write_failures_.erase(failure);
        lock.unlock();
        std::rethrow_exception(error);
    }
}

void SqliteTurnLogRepository::resetConversationContext() {
    waitForPendingWrites();
    std::lock_guard lock(database_mutex_);
    database_.execute(R"SQL(
UPDATE mogo_agent_conversation_state
SET reset_after_turn_id = COALESCE((SELECT MAX(id) FROM mogo_agent_turn_logs), 0)
WHERE singleton_id = 1
)SQL");
}

std::vector<ConversationTurn> SqliteTurnLogRepository::listRecentCompletedTurns(
    std::size_t limit) {
    if (limit == 0 || limit >= static_cast<std::size_t>(std::numeric_limits<int>::max())) {
        throw std::invalid_argument("Invalid MoGo Agent conversation history limit");
    }
    waitForPendingWrites();
    std::lock_guard lock(database_mutex_);
    core_shared::Statement query(database_.handle(), R"SQL(
SELECT input, output, provider_context_json
FROM mogo_agent_turn_logs
WHERE status = 'completed'
  AND id > COALESCE(
      (SELECT reset_after_turn_id
       FROM mogo_agent_conversation_state
       WHERE singleton_id = 1),
      0
  )
ORDER BY id DESC
LIMIT ?
)SQL");
    query.bind(1, static_cast<std::int64_t>(limit));

    std::vector<ConversationTurn> turns;
    while (query.row()) {
        const auto provider_context = nlohmann::json::parse(query.text(2), nullptr, false);
        if (!provider_context.is_array()) {
            throw std::runtime_error("Invalid persisted MoGo Agent Provider context");
        }
        std::vector<std::string> provider_context_items;
        for (const auto& item : provider_context) {
            if (!item.is_string()) {
                throw std::runtime_error("Invalid persisted MoGo Agent Provider context item");
            }
            provider_context_items.push_back(item.get<std::string>());
        }
        turns.push_back({
            .user_message = {.role = AgentMessageRole::user, .content = query.text(0)},
            .provider_context_items_json = std::move(provider_context_items),
            .assistant_message = {.role = AgentMessageRole::assistant, .content = query.text(1)},
        });
    }
    std::reverse(turns.begin(), turns.end());
    return turns;
}

std::vector<AgentTurnLog> SqliteTurnLogRepository::listByDate(const std::string& date) {
    waitForPendingWrites();
    std::lock_guard lock(database_mutex_);
    core_shared::Statement query(database_.handle(), R"SQL(
SELECT logs.id, logs.input, logs.output, logs.response_id, logs.status, logs.error_code,
       logs.created_at, logs.log_date, provider.id, provider.request_json,
       provider.response_json, provider.ttft_ms, provider.ttlt_ms,
       provider.cache_hit_rate
FROM mogo_agent_turn_logs logs
LEFT JOIN mogo_agent_provider_turn_logs provider ON provider.agent_turn_id = logs.id
WHERE logs.log_date = ?
ORDER BY logs.created_at ASC, logs.id ASC, provider.sequence_number ASC
)SQL");
    query.bind(1, date);

    std::vector<AgentTurnLog> logs;
    while (query.row()) {
        const auto id = query.integer(0);
        if (logs.empty() || logs.back().id != id) {
            AgentTurnLog log;
            log.input = query.text(1);
            log.output = query.text(2);
            log.response_id = query.optionalText(3);
            log.status = readStatus(query.text(4));
            log.error_code = query.optionalText(5);
            log.id = id;
            log.created_at = query.text(6);
            log.log_date = query.text(7);
            logs.push_back(std::move(log));
        }
        if (query.integer(8) != 0) {
            ProviderTurn provider_turn{
                .request_json = query.text(9),
                .response_json = query.text(10),
            };
            const auto ttft = query.optionalInteger(11);
            const auto ttlt = query.optionalInteger(12);
            const auto cache_hit_rate = query.optionalDouble(13);
            if (ttft.has_value() != ttlt.has_value() ||
                (ttft && (*ttft < 0 || *ttlt < *ttft))) {
                throw std::runtime_error("Invalid persisted MoGo Agent time cost metrics");
            }
            if (cache_hit_rate &&
                (!std::isfinite(*cache_hit_rate) || *cache_hit_rate < 0.0 ||
                 *cache_hit_rate > 1.0)) {
                throw std::runtime_error("Invalid persisted MoGo Agent cache hit rate");
            }
            if (ttft) {
                provider_turn.performance.emplace();
                provider_turn.performance->time_cost = ProviderTimeCost{
                    .ttft_ms = *ttft, .ttlt_ms = *ttlt};
            }
            if (cache_hit_rate) {
                if (!provider_turn.performance) provider_turn.performance.emplace();
                provider_turn.performance->kv_cache = ProviderKvCache{
                    .cache_hit_rate = *cache_hit_rate};
            }
            logs.back().provider_turns.push_back(std::move(provider_turn));
        }
    }
    return logs;
}

AgentTurnPage SqliteTurnLogRepository::listPage(std::optional<std::int64_t> before_id,
                                                std::size_t page_size) {
    if (page_size == 0 || page_size >= static_cast<std::size_t>(std::numeric_limits<int>::max())) {
        throw std::invalid_argument("Invalid MoGo Agent turn page size");
    }
    waitForPendingWrites();
    std::lock_guard lock(database_mutex_);
    const auto sql = before_id ? R"SQL(
SELECT id, input, output, response_id, status, error_code, created_at, log_date
FROM mogo_agent_turn_logs
WHERE id < ?
ORDER BY id DESC
LIMIT ?
)SQL" : R"SQL(
SELECT id, input, output, response_id, status, error_code, created_at, log_date
FROM mogo_agent_turn_logs
ORDER BY id DESC
LIMIT ?
)SQL";
    core_shared::Statement query(database_.handle(), sql);
    if (before_id) {
        query.bind(1, *before_id);
        query.bind(2, static_cast<std::int64_t>(page_size + 1));
    } else {
        query.bind(1, static_cast<std::int64_t>(page_size + 1));
    }

    AgentTurnPage page;
    while (query.row()) {
        AgentTurnLog turn;
        turn.id = query.integer(0);
        turn.input = query.text(1);
        turn.output = query.text(2);
        turn.response_id = query.optionalText(3);
        turn.status = readStatus(query.text(4));
        turn.error_code = query.optionalText(5);
        turn.created_at = query.text(6);
        turn.log_date = query.text(7);
        page.turns.push_back(std::move(turn));
    }
    const bool has_more = page.turns.size() > page_size;
    if (has_more) page.turns.pop_back();
    if (has_more) page.next_cursor = page.turns.back().id;
    std::reverse(page.turns.begin(), page.turns.end());
    return page;
}

}  // namespace mogo::mogo_agent
