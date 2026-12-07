#pragma once

#include <string>
#include <string_view>

namespace mogo::mogo_agent {

[[nodiscard]] std::string evaluateArithmeticExpression(std::string_view expression);

}  // namespace mogo::mogo_agent
