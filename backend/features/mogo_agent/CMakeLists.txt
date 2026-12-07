add_library(mogo_agent_domain INTERFACE)
target_include_directories(mogo_agent_domain INTERFACE domain/include)

add_library(mogo_agent_application
  application/src/agent_service.cpp
  application/src/conversation_memory.cpp
  application/src/prompt_composer.cpp
  application/src/tools/safe_calculator.cpp
  application/src/token_estimator.cpp
  application/src/tools/tool_runtime.cpp
)
target_include_directories(mogo_agent_application PUBLIC application/include)
target_link_libraries(mogo_agent_application
  PUBLIC mogo_agent_domain mogo_core_shared
  PRIVATE nlohmann_json::nlohmann_json
)

set(MOGO_AGENT_RESOURCE_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/resources")
set(MOGO_AGENT_GENERATED_DIR "${CMAKE_CURRENT_BINARY_DIR}/generated")
file(MAKE_DIRECTORY "${MOGO_AGENT_GENERATED_DIR}")

function(mogo_append_bundled_text output_file source_file relative_path index prefix)
  file(READ "${source_file}" resource_content)
  set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${source_file}")
  set(resource_delimiter "${prefix}${index}")
  string(FIND "${resource_content}" ")${resource_delimiter}\"" delimiter_collision)
  if(NOT delimiter_collision EQUAL -1)
    message(FATAL_ERROR "Bundled resource '${relative_path}' contains its generated raw-string delimiter")
  endif()
  file(APPEND "${output_file}"
    "    BundledTextResource{\"${relative_path}\", R\"${resource_delimiter}(${resource_content})${resource_delimiter}\"},\n")
endfunction()

set(MOGO_AGENT_GENERATED_NATIVE_TOOLS "${MOGO_AGENT_GENERATED_DIR}/mogo_agent_bundled_native_tools.inc")
set(MOGO_AGENT_GENERATED_REGULAR_TOOLS "${MOGO_AGENT_GENERATED_DIR}/mogo_agent_bundled_regular_tools.inc")
set(MOGO_AGENT_GENERATED_SKILLS "${MOGO_AGENT_GENERATED_DIR}/mogo_agent_bundled_skills.inc")
set(MOGO_AGENT_GENERATED_SKILL_REGISTRY "${MOGO_AGENT_GENERATED_DIR}/mogo_agent_bundled_skill_tool_registry.inc")
file(WRITE "${MOGO_AGENT_GENERATED_NATIVE_TOOLS}" "// Generated from resources/tools/native.\n")
file(WRITE "${MOGO_AGENT_GENERATED_REGULAR_TOOLS}" "// Generated from resources/tools/regular.\n")
file(WRITE "${MOGO_AGENT_GENERATED_SKILLS}" "// Generated from resources/skills.\n")

file(GLOB MOGO_AGENT_NATIVE_TOOL_FILES CONFIGURE_DEPENDS
  "${MOGO_AGENT_RESOURCE_ROOT}/tools/native/*/tool.json")
list(SORT MOGO_AGENT_NATIVE_TOOL_FILES)
set(resource_index 0)
foreach(resource_file IN LISTS MOGO_AGENT_NATIVE_TOOL_FILES)
  file(RELATIVE_PATH relative_path "${MOGO_AGENT_RESOURCE_ROOT}" "${resource_file}")
  mogo_append_bundled_text("${MOGO_AGENT_GENERATED_NATIVE_TOOLS}" "${resource_file}"
    "${relative_path}" "${resource_index}" "MOGONT")
  math(EXPR resource_index "${resource_index} + 1")
endforeach()

file(GLOB MOGO_AGENT_REGULAR_TOOL_FILES CONFIGURE_DEPENDS
  "${MOGO_AGENT_RESOURCE_ROOT}/tools/regular/*/tool.json")
list(SORT MOGO_AGENT_REGULAR_TOOL_FILES)
set(resource_index 0)
foreach(resource_file IN LISTS MOGO_AGENT_REGULAR_TOOL_FILES)
  if(resource_file MATCHES "/_")
    continue()
  endif()
  file(RELATIVE_PATH relative_path "${MOGO_AGENT_RESOURCE_ROOT}" "${resource_file}")
  mogo_append_bundled_text("${MOGO_AGENT_GENERATED_REGULAR_TOOLS}" "${resource_file}"
    "${relative_path}" "${resource_index}" "MOGORT")
  math(EXPR resource_index "${resource_index} + 1")
endforeach()

file(GLOB MOGO_AGENT_SKILL_DEFINITIONS CONFIGURE_DEPENDS
  "${MOGO_AGENT_RESOURCE_ROOT}/skills/*/skill.json")
list(SORT MOGO_AGENT_SKILL_DEFINITIONS)
set(resource_index 0)
foreach(skill_definition IN LISTS MOGO_AGENT_SKILL_DEFINITIONS)
  if(skill_definition MATCHES "/_")
    continue()
  endif()
  get_filename_component(skill_directory "${skill_definition}" DIRECTORY)
  get_filename_component(skill_directory_name "${skill_directory}" NAME)
  file(READ "${skill_definition}" skill_definition_content)
  string(JSON skill_prompt_path GET "${skill_definition_content}" prompt)
  set(skill_prompt "${skill_directory}/${skill_prompt_path}")
  if(NOT EXISTS "${skill_prompt}")
    message(FATAL_ERROR "Skill prompt not found: ${skill_prompt}")
  endif()
  file(READ "${skill_prompt}" skill_prompt_content)
  set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS
    "${skill_definition}" "${skill_prompt}")
  set(skill_definition_delimiter "MOGOSD${resource_index}")
  set(skill_prompt_delimiter "MOGOSP${resource_index}")
  string(FIND "${skill_definition_content}" ")${skill_definition_delimiter}\""
    skill_definition_delimiter_collision)
  string(FIND "${skill_prompt_content}" ")${skill_prompt_delimiter}\""
    skill_prompt_delimiter_collision)
  if(NOT skill_definition_delimiter_collision EQUAL -1 OR
     NOT skill_prompt_delimiter_collision EQUAL -1)
    message(FATAL_ERROR "Bundled Skill '${skill_directory_name}' contains its generated raw-string delimiter")
  endif()
  file(APPEND "${MOGO_AGENT_GENERATED_SKILLS}"
    "    BundledSkillResource{\"${skill_directory_name}\", R\"${skill_definition_delimiter}(${skill_definition_content})${skill_definition_delimiter}\", R\"${skill_prompt_delimiter}(${skill_prompt_content})${skill_prompt_delimiter}\"},\n")
  math(EXPR resource_index "${resource_index} + 1")
endforeach()

set(MOGO_AGENT_SKILL_TOOL_REGISTRY "${MOGO_AGENT_RESOURCE_ROOT}/registries/skill-tools.json")
file(READ "${MOGO_AGENT_SKILL_TOOL_REGISTRY}" skill_tool_registry_content)
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${MOGO_AGENT_SKILL_TOOL_REGISTRY}")
string(FIND "${skill_tool_registry_content}" ")MOGOREG\"" registry_delimiter_collision)
if(NOT registry_delimiter_collision EQUAL -1)
  message(FATAL_ERROR "Skill-Tool registry contains its generated raw-string delimiter")
endif()
file(WRITE "${MOGO_AGENT_GENERATED_SKILL_REGISTRY}"
  "R\"MOGOREG(${skill_tool_registry_content})MOGOREG\"\n")

add_library(mogo_agent_tools infrastructure/tools/src/bundled_tool_catalog.cpp)
target_include_directories(mogo_agent_tools
  PUBLIC infrastructure/tools/include
  PRIVATE "${MOGO_AGENT_GENERATED_DIR}"
)
target_link_libraries(mogo_agent_tools
  PUBLIC mogo_agent_application
  PRIVATE nlohmann_json::nlohmann_json
)

set(MOGO_AGENT_PROMPT_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/resources/prompts")
set(MOGO_AGENT_PROMPT_MANIFEST "${MOGO_AGENT_PROMPT_ROOT}/manifest.json")
set(MOGO_AGENT_GENERATED_PROMPTS "${MOGO_AGENT_GENERATED_DIR}/mogo_agent_bundled_prompt_layers.inc")

file(READ "${MOGO_AGENT_PROMPT_MANIFEST}" MOGO_AGENT_PROMPT_MANIFEST_JSON)
string(JSON MOGO_AGENT_PROMPT_LAYER_COUNT LENGTH "${MOGO_AGENT_PROMPT_MANIFEST_JSON}" layers)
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
target_link_libraries(mogo_agent_sqlite
  PUBLIC mogo_agent_application
  PRIVATE mogo_sqlite Threads::Threads nlohmann_json::nlohmann_json
)

add_library(mogo_agent_deepseek infrastructure/deepseek/src/deepseek_responses_provider.cpp)
target_sources(mogo_agent_deepseek PRIVATE infrastructure/deepseek/src/sse_decoder.cpp)
target_include_directories(mogo_agent_deepseek PUBLIC infrastructure/deepseek/include)
target_link_libraries(mogo_agent_deepseek PUBLIC mogo_agent_application PRIVATE nlohmann_json::nlohmann_json)

if(MOGO_ENABLE_HTTP)
  add_library(mogo_agent_libhv infrastructure/libhv/src/libhv_http_transport.cpp)
  target_include_directories(mogo_agent_libhv PUBLIC infrastructure/libhv/include)
  target_link_libraries(mogo_agent_libhv PUBLIC mogo_agent_deepseek hv_static)
endif()
