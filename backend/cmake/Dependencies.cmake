include(FetchContent)

set(FETCHCONTENT_UPDATES_DISCONNECTED ON)

if(MOGO_FEATURE_PERSONAL_FINANCE OR MOGO_FEATURE_INVESTMENT_MANAGEMENT OR MOGO_FEATURE_DATA_BACKUP)
  if(ANDROID)
    include(${CMAKE_CURRENT_LIST_DIR}/AndroidSQLite.cmake)
  else()
    find_package(SQLite3 REQUIRED)
  endif()
endif()

if(MOGO_FEATURE_USER_PROFILE OR MOGO_FEATURE_DATA_BACKUP OR MOGO_FEATURE_MOGO_AGENT OR MOGO_ENABLE_NATIVE)
  add_library(mogo_json INTERFACE)
  target_include_directories(mogo_json INTERFACE "${CMAKE_CURRENT_LIST_DIR}/../third_party")
  add_library(nlohmann_json::nlohmann_json ALIAS mogo_json)
endif()

if(MOGO_ENABLE_HTTP)
  set(BUILD_SHARED OFF CACHE BOOL "" FORCE)
  set(BUILD_STATIC ON CACHE BOOL "" FORCE)
  set(BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
  set(BUILD_UNITTEST OFF CACHE BOOL "" FORCE)
  set(WITH_HTTP ON CACHE BOOL "" FORCE)
  set(WITH_HTTP_SERVER ON CACHE BOOL "" FORCE)
  set(WITH_HTTP_CLIENT ${MOGO_FEATURE_MOGO_AGENT} CACHE BOOL "" FORCE)
  if(MOGO_FEATURE_MOGO_AGENT AND NOT APPLE)
    set(WITH_OPENSSL ON CACHE BOOL "" FORCE)
  endif()

  FetchContent_Declare(
    libhv
    GIT_REPOSITORY https://github.com/ithewei/libhv.git
    GIT_TAG v1.3.4
    GIT_SHALLOW TRUE
  )
  FetchContent_MakeAvailable(libhv)
endif()
