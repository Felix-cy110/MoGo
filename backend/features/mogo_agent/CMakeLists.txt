add_library(mogo_agent_domain INTERFACE)
target_include_directories(mogo_agent_domain INTERFACE domain/include)

add_library(mogo_agent_application
  application/src/agent_service.cpp
  application/src/conversation_memory.cpp
  application/src/token_estimator.cpp
)
target_include_directories(mogo_agent_application PUBLIC application/include)
target_link_libraries(mogo_agent_application PUBLIC mogo_agent_domain mogo_core_shared)

add_library(mogo_agent_json infrastructure/json/src/json_settings_repository.cpp)
target_include_directories(mogo_agent_json PUBLIC infrastructure/json/include)
target_link_libraries(mogo_agent_json
  PUBLIC mogo_agent_application
  PRIVATE nlohmann_json::nlohmann_json
)

add_library(mogo_agent_sqlite infrastructure/sqlite/src/sqlite_turn_log_repository.cpp)
target_include_directories(mogo_agent_sqlite PUBLIC infrastructure/sqlite/include)
find_package(Threads REQUIRED)
target_link_libraries(mogo_agent_sqlite PUBLIC mogo_agent_application PRIVATE mogo_sqlite Threads::Threads)

add_library(mogo_agent_deepseek infrastructure/deepseek/src/deepseek_responses_provider.cpp)
target_sources(mogo_agent_deepseek PRIVATE infrastructure/deepseek/src/sse_decoder.cpp)
target_include_directories(mogo_agent_deepseek PUBLIC infrastructure/deepseek/include)
target_link_libraries(mogo_agent_deepseek PUBLIC mogo_agent_application PRIVATE nlohmann_json::nlohmann_json)

if(MOGO_ENABLE_HTTP)
  add_library(mogo_agent_libhv infrastructure/libhv/src/libhv_http_transport.cpp)
  target_include_directories(mogo_agent_libhv PUBLIC infrastructure/libhv/include)
  target_link_libraries(mogo_agent_libhv PUBLIC mogo_agent_deepseek hv_static)
endif()
