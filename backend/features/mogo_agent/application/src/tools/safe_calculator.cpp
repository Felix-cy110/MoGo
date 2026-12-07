#include "mogo/mogo_agent/application/tools/safe_calculator.hpp"

#include "mogo/core_shared/error.hpp"

#include <cmath>
#include <cstddef>
#include <iomanip>
#include <limits>
#include <sstream>
#include <string>

namespace mogo::mogo_agent {
namespace {

using core_shared::ApplicationError;

class ArithmeticParser final {
public:
    explicit ArithmeticParser(std::string_view expression) : expression_(expression) {
        if (expression_.empty() || expression_.size() > 1'000) {
            fail("CALC_EXPRESSION_INVALID", "Expression is empty or too large");
        }
    }

    double parse() {
        const auto value = parseAddition(0);
        skipWhitespace();
        if (position_ != expression_.size()) {
            fail("CALC_EXPRESSION_INVALID", "Expression contains unsupported characters");
        }
        return finite(value);
    }

private:
    [[noreturn]] static void fail(const char* code, const char* message) {
        throw ApplicationError(400, code, message);
    }

    void guardDepth(std::size_t depth) const {
        if (depth > 128) fail("CALC_EXPRESSION_TOO_DEEP", "Expression is nested too deeply");
    }

    void skipWhitespace() {
        while (position_ < expression_.size()) {
            const auto character = expression_[position_];
            if (character != ' ' && character != '\t' && character != '\r' &&
                character != '\n') {
                break;
            }
            ++position_;
        }
    }

    bool consume(char expected) {
        skipWhitespace();
        if (position_ >= expression_.size() || expression_[position_] != expected) return false;
        ++position_;
        return true;
    }

    double parseAddition(std::size_t depth) {
        guardDepth(depth);
        auto value = parseMultiplication(depth + 1);
        while (true) {
            if (consume('+')) {
                value = finite(value + parseMultiplication(depth + 1));
            } else if (consume('-')) {
                value = finite(value - parseMultiplication(depth + 1));
            } else {
                return value;
            }
        }
    }

    double parseMultiplication(std::size_t depth) {
        guardDepth(depth);
        auto value = parseUnary(depth + 1);
        while (true) {
            if (consume('*')) {
                value = finite(value * parseUnary(depth + 1));
            } else if (consume('/')) {
                const auto divisor = parseUnary(depth + 1);
                if (divisor == 0.0) fail("CALC_DIVISION_BY_ZERO", "Division by zero");
                value = finite(value / divisor);
            } else if (consume('%')) {
                const auto divisor = parseUnary(depth + 1);
                if (divisor == 0.0) fail("CALC_DIVISION_BY_ZERO", "Division by zero");
                value = finite(std::fmod(value, divisor));
            } else {
                return value;
            }
        }
    }

    double parseUnary(std::size_t depth) {
        guardDepth(depth);
        if (consume('+')) return parseUnary(depth + 1);
        if (consume('-')) return finite(-parseUnary(depth + 1));
        return parsePower(depth + 1);
    }

    double parsePower(std::size_t depth) {
        guardDepth(depth);
        const auto base = parsePrimary(depth + 1);
        if (!consume('^')) return base;
        return finite(std::pow(base, parseUnary(depth + 1)));
    }

    double parsePrimary(std::size_t depth) {
        guardDepth(depth);
        if (consume('(')) {
            const auto value = parseAddition(depth + 1);
            if (!consume(')')) fail("CALC_EXPRESSION_INVALID", "Missing closing parenthesis");
            return value;
        }
        return parseNumber();
    }

    double parseNumber() {
        skipWhitespace();
        const auto start = position_;
        bool has_digits = false;
        while (position_ < expression_.size() && expression_[position_] >= '0' &&
               expression_[position_] <= '9') {
            has_digits = true;
            ++position_;
        }
        if (position_ < expression_.size() && expression_[position_] == '.') {
            ++position_;
            while (position_ < expression_.size() && expression_[position_] >= '0' &&
                   expression_[position_] <= '9') {
                has_digits = true;
                ++position_;
            }
        }
        if (!has_digits) fail("CALC_EXPRESSION_INVALID", "Expected a number");
        if (position_ < expression_.size() &&
            (expression_[position_] == 'e' || expression_[position_] == 'E')) {
            const auto exponent = position_++;
            if (position_ < expression_.size() &&
                (expression_[position_] == '+' || expression_[position_] == '-')) {
                ++position_;
            }
            const auto exponent_digits = position_;
            while (position_ < expression_.size() && expression_[position_] >= '0' &&
                   expression_[position_] <= '9') {
                ++position_;
            }
            if (position_ == exponent_digits) {
                position_ = exponent;
                fail("CALC_EXPRESSION_INVALID", "Invalid numeric exponent");
            }
        }

        try {
            return finite(std::stod(std::string(expression_.substr(start, position_ - start))));
        } catch (...) {
            fail("CALC_EXPRESSION_INVALID", "Invalid number");
        }
    }

    static double finite(double value) {
        if (!std::isfinite(value)) {
            fail("CALC_RESULT_NOT_FINITE", "Expression result is not finite");
        }
        return value == 0.0 ? 0.0 : value;
    }

    std::string_view expression_;
    std::size_t position_{};
};

std::string formatResult(double value) {
    std::ostringstream output;
    output << std::setprecision(std::numeric_limits<double>::max_digits10) << value;
    return output.str();
}

}  // namespace

std::string evaluateArithmeticExpression(std::string_view expression) {
    return formatResult(ArithmeticParser(expression).parse());
}

}  // namespace mogo::mogo_agent
