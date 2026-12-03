add_library(mogo_agent_domain INTERFACE)
target_include_directories(mogo_agent_domain INTERFACE domain/include)

add_library(mogo_agent_application
  application/src/agent_service.cpp
  application/src/conversation_memory.cpp
  application/src/prompt_composer.cpp
  application/src/token_estimator.cpp
)
target_include_directories(mogo_agent_application PUBLIC application/include)
target_link_libraries(mogo_agent_application PUBLIC mogo_agent_domain mogo_core_shared)

set(MOGO_AGENT_PROMPT_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/resources/prompts")
set(MOGO_AGENT_PROMPT_MANIFEST "${MOGO_AGENT_PROMPT_ROOT}/manifest.json")
set(MOGO_AGENT_GENERATED_DIR "${CMAKE_CURRENT_BINARY_DIR}/generated")
set(MOGO_AGENT_GENERATED_PROMPTS "${MOGO_AGENT_GENERATED_DIR}/mogo_agent_bundled_prompt_layers.inc")

file(READ "${MOGO_AGENT_PROMPT_MANIFEST}" MOGO_AGENT_PROMPT_MANIFEST_JSON)
string(JSON MOGO_AGENT_PROMPT_LAYER_COUNT LENGTH "${MOGO_AGENT_PROMPT_MANIFEST_JSON}" layers)
file(MAKE_DIRECTORY "${MOGO_AGENT_GENERATED_DIR}")
file(WRITE "${MOGO_AGENT_GENERATED_PROMPTS}" "// Generated from resources/prompts/manifest.json.\n")
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${MOGO_AGENT_PROMPT_MANIFEST}")

if(MOGO_AGENT_PROMPT_LAYER_COUNT GREATER 0)
  math(EXPR MOGO_AGENT_PROMPT_LAST_INDEX "${MOGO_AGENT_PROMPT_LAYER_COUNT} - 1")
  foreach(MOGO_AGENT_PROMPT_INDEX RANGE 0 ${MOGO_AGENT_PROMPT_LAST_INDEX})
    string(JSON MOGO_AGENT_PROMPT_ENABLED GET
      "${MOGO_AGENT_PROMPT_MANIFEST_JSON}" layers ${MOGO_AGENT_PROMPT_INDEX} enabled)
    if(NOT MOGO_AGENT_PROMPT_ENABLED)
      continue()
    endif()

    string(JSON MOGO_AGENT_PROMPT_ID GET
      "${MOGO_AGENT_PROMPT_MANIFEST_JSON}" layers ${MOGO_AGENT_PROMPT_INDEX} id)
    string(JSON MOGO_AGENT_PROMPT_PATH GET
      "${MOGO_AGENT_PROMPT_MANIFEST_JSON}" layers ${MOGO_AGENT_PROMPT_INDEX} path)
    string(JSON MOGO_AGENT_PROMPT_ROLE GET
      "${MOGO_AGENT_PROMPT_MANIFEST_JSON}" layers ${MOGO_AGENT_PROMPT_INDEX} role)
    string(JSON MOGO_AGENT_PROMPT_ORDER GET
      "${MOGO_AGENT_PROMPT_MANIFEST_JSON}" layers ${MOGO_AGENT_PROMPT_INDEX} order)
    if(NOT MOGO_AGENT_PROMPT_ROLE STREQUAL "system")
      message(FATAL_ERROR "Enabled base prompt '${MOGO_AGENT_PROMPT_ID}' must use the system role")
    endif()

    set(MOGO_AGENT_PROMPT_FILE "${MOGO_AGENT_PROMPT_ROOT}/${MOGO_AGENT_PROMPT_PATH}")
    if(NOT EXISTS "${MOGO_AGENT_PROMPT_FILE}")
      message(FATAL_ERROR "Prompt file not found: ${MOGO_AGENT_PROMPT_FILE}")
    endif()
    file(READ "${MOGO_AGENT_PROMPT_FILE}" MOGO_AGENT_PROMPT_CONTENT)
    set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${MOGO_AGENT_PROMPT_FILE}")

    set(MOGO_AGENT_PROMPT_DELIMITER "MOGO${MOGO_AGENT_PROMPT_INDEX}")
    string(FIND "${MOGO_AGENT_PROMPT_CONTENT}"
      ")${MOGO_AGENT_PROMPT_DELIMITER}\"" MOGO_AGENT_PROMPT_DELIMITER_COLLISION)
    if(NOT MOGO_AGENT_PROMPT_DELIMITER_COLLISION EQUAL -1)
      message(FATAL_ERROR "Prompt '${MOGO_AGENT_PROMPT_ID}' contains its generated raw-string delimiter")
    endif()
    file(APPEND "${MOGO_AGENT_GENERATED_PROMPTS}"
      "    PromptLayer{\"${MOGO_AGENT_PROMPT_ID}\", ${MOGO_AGENT_PROMPT_ORDER}, R\"${MOGO_AGENT_PROMPT_DELIMITER}(${MOGO_AGENT_PROMPT_CONTENT})${MOGO_AGENT_PROMPT_DELIMITER}\"},\n")
  endforeach()
endif()

add_library(mogo_agent_prompts infrastructure/prompts/src/bundled_prompt_loader.cpp)
target_include_directories(mogo_agent_prompts
  PUBLIC infrastructure/prompts/include
  PRIVATE "${MOGO_AGENT_GENERATED_DIR}"
)
target_link_libraries(mogo_agent_prompts PUBLIC mogo_agent_application)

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
