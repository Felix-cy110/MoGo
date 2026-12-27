#include "mogo/core_shared/error.hpp"
#include "mogo/personal_finance/application/finance_service.hpp"
#include "mogo/personal_finance/sqlite/sqlite_finance_repository.hpp"

#include <chrono>
#include <filesystem>
#include <functional>
#include <iostream>
#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

namespace {

using mogo::core_shared::ApplicationError;
using namespace mogo::personal_finance;

class TemporaryDatabase final {
public:
    TemporaryDatabase() {
        const auto nonce = std::chrono::steady_clock::now().time_since_epoch().count();
        path_ = std::filesystem::temp_directory_path() /
                ("mogo-personal-finance-" + std::to_string(nonce) + ".db");
    }

    ~TemporaryDatabase() {
        std::error_code error;
        std::filesystem::remove(path_, error);
        std::filesystem::remove(path_.string() + "-shm", error);
        std::filesystem::remove(path_.string() + "-wal", error);
    }

    [[nodiscard]] std::string path() const { return path_.string(); }

private:
    std::filesystem::path path_;
};

void require(bool condition, const std::string& message) {
    if (!condition) throw std::runtime_error(message);
}

template <typename Action>
void requireApplicationError(const std::string& expected_code, Action action) {
    try {
        action();
    } catch (const ApplicationError& error) {
        require(error.code() == expected_code,
                "expected error " + expected_code + ", got " + error.code());
        return;
    }
    throw std::runtime_error("expected ApplicationError with code " + expected_code);
}

const Category& categoryByCode(const std::vector<Category>& categories, const std::string& code) {
    for (const auto& category : categories) {
        if (category.code == code) return category;
    }
    throw std::runtime_error("missing category " + code);
}

void testDomainPolicies() {
    const BudgetUsage unused(0, 10'000);
    require(unused.percentage() == 0, "empty budget usage must be zero");
    require(unused.remainingCents() == 10'000, "unused budget must remain available");
    require(!unused.reached(80), "unused budget must not reach warning threshold");

    const BudgetUsage warning(8'000, 10'000);
    require(warning.percentage() == 80, "budget usage must use integer percentage");
    require(warning.reached(80), "80 percent must reach warning threshold");
    require(!warning.reached(100), "80 percent must not reach exceeded threshold");

    const BudgetUsage exceeded(12'000, 10'000);
    require(exceeded.remainingCents() == 0, "remaining budget must not become negative");
    require(exceeded.reached(100), "overspending must reach exceeded threshold");

    const Category other{.code = "OTHER", .note_policy = "REQUIRED"};
    require(other.isProtected(), "other category must be protected by domain policy");
    require(other.requiresNote(), "other category must require a note");

    const Expense historical{.expense_date = "2026-11-19", .occurred_at = "2026-11-19T18:00:00"};
    require(!historical.canEditOn("2026-11-20"), "historical expense must be locked");
    const Expense backfilled{.expense_date = "2026-11-19", .occurred_at = "2026-11-20T09:00:00"};
    require(backfilled.canEditOn("2026-11-20"), "today's backfill must remain editable");

    const Category custom{.code = "CUSTOM_TEST", .note_policy = "OPTIONAL"};
    require(!custom.isProtected(), "custom category must remain mutable");
    require(!custom.requiresNote(), "custom category notes must be optional");
}

void testSeedAndCategories() {
    TemporaryDatabase database;
    SqliteFinanceRepository repository(database.path());
    FinanceService service(repository);

    const auto categories = service.getCategories();
    require(categories.size() == 4, "expected four seeded categories");
    require(categoryByCode(categories, "MEAL").note_policy == "OPTIONAL", "meal must allow notes");
    require(categoryByCode(categories, "OTHER").note_policy == "REQUIRED", "other must require notes");

    const Category custom = service.addCategory(CategoryInput{.name = "  日用品  "});
    require(custom.name == "日用品", "custom category name must be trimmed");
    require(custom.note_policy == "OPTIONAL", "custom category notes must be optional");
    require(!custom.system, "custom category must not be a system category");
    requireApplicationError("CATEGORY_NAME_EXISTS", [&] {
        service.addCategory(CategoryInput{.name = "日用品"});
    });

    const Category renamed = service.updateCategory(custom.id, CategoryInput{.name = "家庭用品"});
    require(renamed.name == "家庭用品", "category name must be editable");
    require(!renamed.i18n_key, "edited category must use its user-defined name");
    require(service.searchCategories("家庭").size() == 1, "category search must support partial names");

    const Category deleted = service.deleteCategory(custom.id);
    require(!deleted.active, "deleting a category must deactivate it");
    require(service.getCategories().size() == 4, "deleted category must leave the expense selector");
    const auto all_categories = service.searchCategories("");
    require(all_categories.size() == 5, "management search must include deleted categories");
    require(!all_categories.back().active, "deleted categories must sort after active categories");
    requireApplicationError("CATEGORY_NOT_FOUND", [&] {
        service.updateCategory(custom.id, CategoryInput{.name = "不能修改"});
    });
}

void testDeletedCategoryKeepsHistoricalName() {
    TemporaryDatabase database;
    SqliteFinanceRepository repository(database.path());
    FinanceService service(repository);
    const std::string date = "2026-11-17";
    const Category category = service.addCategory(CategoryInput{.name = "旅行"});

    service.saveBudget(BudgetInput{.date = date, .amount_cents = 10000});
    service.addExpense(ExpenseInput{
        .date = date,
        .amount_cents = 1200,
        .category_id = category.id,
        .note = "车票",
    });
    service.deleteCategory(category.id);

    const Dashboard dashboard = service.getDashboard(date);
    require(dashboard.expense_count == 1, "historical expense must survive category deletion");
    require(dashboard.expenses.front().category_name == "旅行",
            "historical expense must retain the deleted category name");
    require(dashboard.category_totals.front().category_name == "旅行",
            "historical category summary must retain the deleted category name");
    requireApplicationError("CATEGORY_NOT_FOUND", [&] {
        service.addExpense(ExpenseInput{
            .date = date,
            .amount_cents = 100,
            .category_id = category.id,
        });
    });
}

void testOtherCategoryIsProtected() {
    TemporaryDatabase database;
    SqliteFinanceRepository repository(database.path());
    FinanceService service(repository);
    const Category other = categoryByCode(service.getCategories(), "OTHER");

    for (const std::string name : {"重命名", "其他", ""}) {
        requireApplicationError("CATEGORY_PROTECTED", [&] {
            service.updateCategory(other.id, CategoryInput{.name = name});
        });
    }
    requireApplicationError("CATEGORY_PROTECTED", [&] {
        service.deleteCategory(other.id);
    });

    const Category preserved = categoryByCode(service.getCategories(), "OTHER");
    require(preserved.id == other.id && preserved.name == other.name && preserved.active,
            "rejected mutations must leave Other available and unchanged");
    require(preserved.i18n_key == other.i18n_key && preserved.note_policy == "REQUIRED",
            "rejected mutations must preserve Other translation and note policy");
    const auto expense = service.addExpense(ExpenseInput{
        .date = "2026-11-18",
        .amount_cents = 100,
        .category_id = other.id,
        .note = "测试",
    });
    require(expense.expense.category_code == "OTHER", "Other must remain usable for expenses");

    const Category meal = categoryByCode(service.getCategories(), "MEAL");
    require(service.updateCategory(meal.id, CategoryInput{.name = "三餐"}).name == "三餐",
            "other built-in categories must remain editable");
    require(!service.deleteCategory(meal.id).active,
            "other built-in categories must remain deletable");
    const Category custom = service.addCategory(CategoryInput{.name = "Other"});
    require(service.updateCategory(custom.id, CategoryInput{.name = "Misc"}).name == "Misc",
            "custom categories named Other must remain editable");
    require(!service.deleteCategory(custom.id).active,
            "custom categories must remain deletable");
}

void testAnalyticsDashboard() {
    TemporaryDatabase database;
    SqliteFinanceRepository repository(database.path());
    FinanceService service(repository);
    const auto categories = service.getCategories();
    const auto& meal = categoryByCode(categories, "MEAL");
    const auto& commute = categoryByCode(categories, "COMMUTE");

    const AnalyticsDashboard empty = service.getAnalytics("2026-11-16", "2026-11-17");
    require(!empty.earliest_expense_date.has_value(),
            "empty ledger must report null earliest_expense_date");

    service.addExpense(ExpenseInput{.date = "2026-11-16", .amount_cents = 1800, .category_id = meal.id});
    service.addExpense(ExpenseInput{.date = "2026-11-17", .amount_cents = 1200, .category_id = commute.id});
    service.addExpense(ExpenseInput{.date = "2026-11-17", .amount_cents = 800, .category_id = meal.id});
    service.addExpense(ExpenseInput{.date = "2026-11-18", .amount_cents = 9999, .category_id = meal.id});

    const AnalyticsDashboard dashboard = service.getAnalytics("2026-11-16", "2026-11-17");
    require(dashboard.earliest_expense_date == std::optional<std::string>("2026-11-16"),
            "analytics must report the earliest expense date across the ledger");
    require(dashboard.total_amount_cents == 3800, "analytics total must cover the requested range");
    require(dashboard.expense_count == 3, "analytics expense count must cover the requested range");
    require(dashboard.days.size() == 2, "analytics must group totals by day");
    require(dashboard.days.front().date == "2026-11-16", "analytics days must sort ascending");
    require(dashboard.category_totals.size() == 2, "analytics must group totals by category");
    require(dashboard.category_totals.front().category_code == "MEAL",
            "analytics categories must sort by amount descending");
    require(dashboard.category_totals.front().amount_cents == 2600,
            "analytics category total must sum all days");
    require(dashboard.category_days.size() == 2,
            "analytics must group daily totals per category");
    const auto findCategoryDays = [&](std::int64_t category_id) -> const CategoryDailyTotals* {
        for (const auto& entry : dashboard.category_days) {
            if (entry.category_id == category_id) return &entry;
        }
        return nullptr;
    };
    const auto* meal_days = findCategoryDays(meal.id);
    const auto* commute_days = findCategoryDays(commute.id);
    require(meal_days != nullptr && meal_days->days.size() == 2 &&
                meal_days->days[0].date == "2026-11-16" && meal_days->days[0].amount_cents == 1800 &&
                meal_days->days[1].date == "2026-11-17" && meal_days->days[1].amount_cents == 800,
            "meal category_days must include only in-range daily totals");
    require(commute_days != nullptr && commute_days->days.size() == 1 &&
                commute_days->days[0].date == "2026-11-17" && commute_days->days[0].amount_cents == 1200,
            "commute category_days must include its in-range daily total");
    const AnalyticsDashboard narrower = service.getAnalytics("2026-11-17", "2026-11-18");
    require(narrower.earliest_expense_date == std::optional<std::string>("2026-11-16"),
            "earliest_expense_date must reflect the ledger minimum even outside the requested range");
    requireApplicationError("VALIDATION_ERROR", [&] {
        service.getAnalytics("2026-11-18", "2026-11-17");
    });
}

void testExpenseWorkflow() {
    TemporaryDatabase database;
    SqliteFinanceRepository repository(database.path());
    FinanceService service(repository);
    const auto categories = service.getCategories();
    const auto meal = categoryByCode(categories, "MEAL");
    const auto commute = categoryByCode(categories, "COMMUTE");
    const auto other = categoryByCode(categories, "OTHER");
    const std::string date = "2026-11-17";

    requireApplicationError("VALIDATION_ERROR", [&] {
        service.saveBudget(BudgetInput{.date = date, .amount_cents = -1});
    });

    const std::string zero_budget_date = "2026-11-16";
    const auto zero_saved = service.saveBudget(BudgetInput{.date = zero_budget_date, .amount_cents = 0});
    require(zero_saved.amount_cents == 0, "zero budget must be accepted");
    const auto zero_expense = service.addExpense(ExpenseInput{
        .date = zero_budget_date,
        .amount_cents = 500,
        .category_id = meal.id,
        .note = "无预算",
    });
    require(zero_expense.alerts.empty(), "zero budget must not trigger alerts");
    const Dashboard zero_dashboard = service.getDashboard(zero_budget_date);
    require(zero_dashboard.budget_amount_cents == 0, "zero budget dashboard amount must be zero");
    require(zero_dashboard.remaining_amount_cents == 0, "zero budget remaining amount must be zero");
    require(zero_dashboard.usage_percent == 0, "zero budget usage percent must be zero");

    service.saveBudget(BudgetInput{.date = date, .amount_cents = 10000});
    requireApplicationError("NOTE_REQUIRED", [&] {
        service.addExpense(ExpenseInput{
            .date = date,
            .amount_cents = 100,
            .category_id = other.id,
        });
    });

    const auto first = service.addExpense(ExpenseInput{
        .date = date,
        .amount_cents = 7900,
        .category_id = meal.id,
        .note = "午餐",
        .client_request_id = "request-1",
    });
    require(first.alerts.empty(), "79 percent must not trigger an alert");

    const auto warning = service.addExpense(ExpenseInput{
        .date = date,
        .amount_cents = 100,
        .category_id = commute.id,
        .client_request_id = "request-2",
    });
    require(warning.alerts.size() == 1, "80 percent must trigger one alert");
    require(warning.alerts.front().code == "BUDGET_WARNING", "expected warning alert");

    const auto duplicate = service.addExpense(ExpenseInput{
        .date = date,
        .amount_cents = 100,
        .category_id = commute.id,
        .client_request_id = "request-2",
    });
    require(duplicate.expense.id == warning.expense.id, "idempotent request must reuse expense");
    require(duplicate.total_amount_cents == 8000, "idempotent request must not change total");
    requireApplicationError("VALIDATION_ERROR", [&] {
        service.addExpense(ExpenseInput{
            .date = date,
            .amount_cents = 100,
            .category_id = commute.id,
            .client_request_id = std::string(81, 'x'),
        });
    });

    service.addExpense(ExpenseInput{
        .date = date,
        .amount_cents = 100,
        .category_id = commute.id,
        .client_request_id = "   ",
    });
    service.addExpense(ExpenseInput{
        .date = date,
        .amount_cents = 100,
        .category_id = commute.id,
        .client_request_id = "",
    });

    const auto exceeded = service.addExpense(ExpenseInput{
        .date = date,
        .amount_cents = 2000,
        .category_id = other.id,
        .note = "临时支出",
        .client_request_id = "request-3",
    });
    require(exceeded.alerts.size() == 1, "100 percent must trigger one new alert");
    require(exceeded.alerts.front().code == "BUDGET_EXCEEDED", "expected exceeded alert");

    const auto locked = repository.insertExpense(
        date, 500, meal, std::nullopt, std::nullopt, "2000-01-01T12:00:00");
    requireApplicationError("EXPENSE_EDIT_FORBIDDEN", [&] {
        service.updateExpense(locked.id, ExpenseUpdateInput{
            .amount_cents = 600,
            .category_id = commute.id,
            .note = std::nullopt,
        });
    });

    const auto updated = service.updateExpense(first.expense.id, ExpenseUpdateInput{
        .amount_cents = 7000,
        .category_id = commute.id,
        .note = std::nullopt,
    });
    require(updated.expense.id == first.expense.id, "editing must preserve the expense id");
    require(updated.expense.category_code == "COMMUTE", "editing must update the category");
    require(updated.total_amount_cents == 9800, "editing must recalculate the total");

    const Dashboard dashboard = service.getDashboard(date);
    require(dashboard.expense_count == 6, "editing must not insert a new expense");
    require(dashboard.total_amount_cents == 9800, "dashboard total must reflect the edit");
    require(dashboard.category_totals.size() == 3, "dashboard must rebuild category totals");
}

void testRenamedBuiltInCategoryKeepsCustomName() {
    TemporaryDatabase database;
    SqliteFinanceRepository repository(database.path());
    FinanceService service(repository);
    const std::string date = "2026-11-20";
    const auto categories = service.getCategories();
    const Category meal = categoryByCode(categories, "MEAL");
    const Category snack = categoryByCode(categories, "SNACK");

    const Category renamed = service.updateCategory(snack.id, CategoryInput{.name = "吃东西"});
    require(renamed.code == "SNACK", "renaming must preserve built-in category code");
    require(renamed.name == "吃东西", "renaming must store the custom category name");
    require(!renamed.i18n_key.has_value(), "renaming a built-in category must clear i18n_key");

    service.addExpense(ExpenseInput{.date = date, .amount_cents = 1500, .category_id = renamed.id});
    service.addExpense(ExpenseInput{.date = date, .amount_cents = 2500, .category_id = meal.id});

    const Dashboard dashboard = service.getDashboard(date);
    for (const auto& expense : dashboard.expenses) {
        if (expense.category_id == renamed.id) {
            require(expense.category_name == "吃东西", "expense must report renamed built-in name");
            require(!expense.category_i18n_key.has_value(), "expense must clear category_i18n_key");
        } else if (expense.category_id == meal.id) {
            require(expense.category_i18n_key == std::optional<std::string>("category.meal"),
                    "untouched built-in expense must preserve category_i18n_key");
        }
    }
    for (const auto& total : dashboard.category_totals) {
        if (total.category_id == renamed.id) {
            require(total.category_name == "吃东西", "dashboard total must report renamed name");
            require(!total.category_i18n_key.has_value(),
                    "dashboard total must clear category_i18n_key");
        } else if (total.category_id == meal.id) {
            require(total.category_i18n_key == std::optional<std::string>("category.meal"),
                    "untouched built-in dashboard total must preserve category_i18n_key");
        }
    }

    const AnalyticsDashboard analytics = service.getAnalytics(date, date);
    for (const auto& total : analytics.category_totals) {
        if (total.category_id == renamed.id) {
            require(total.category_name == "吃东西", "analytics total must report renamed name");
            require(!total.category_i18n_key.has_value(),
                    "analytics total must clear category_i18n_key");
        } else if (total.category_id == meal.id) {
            require(total.category_i18n_key == std::optional<std::string>("category.meal"),
                    "untouched built-in analytics total must preserve category_i18n_key");
        }
    }
}


}  // namespace

int main() {
    const std::vector<std::pair<std::string, std::function<void()>>> tests = {
        {"domain policies", testDomainPolicies},
        {"seed and categories", testSeedAndCategories},
        {"deleted category history", testDeletedCategoryKeepsHistoricalName},
        {"protected Other category", testOtherCategoryIsProtected},
        {"analytics dashboard", testAnalyticsDashboard},
        {"renamed built-in category", testRenamedBuiltInCategoryKeepsCustomName},
        {"expense workflow", testExpenseWorkflow},
    };

    int failures = 0;
    for (const auto& [name, test] : tests) {
        try {
            test();
            std::cout << "[PASS] " << name << '\n';
        } catch (const std::exception& error) {
            ++failures;
            std::cerr << "[FAIL] " << name << ": " << error.what() << '\n';
        }
    }
    return failures == 0 ? 0 : 1;
}
