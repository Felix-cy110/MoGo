#pragma once

#include "mogo/personal_finance/domain/dashboard.hpp"

#include <cstdint>
#include <optional>
#include <string>
#include <vector>

namespace mogo::personal_finance {

struct DailyTotal {
    std::string date;
    MoneyCents amount_cents{};
    int expense_count{};
};

struct CategoryDailyTotals {
    std::int64_t category_id{};
    std::vector<DailyTotal> days;
};

struct AnalyticsDashboard {
    std::string start_date;
    std::string end_date;
    std::optional<std::string> earliest_expense_date;
    MoneyCents total_amount_cents{};
    int expense_count{};
    std::vector<DailyTotal> days;
    std::vector<CategoryTotal> category_totals;
    std::vector<CategoryDailyTotals> category_days;
};

}  // namespace mogo::personal_finance
