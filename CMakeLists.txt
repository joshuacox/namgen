cmake_minimum_required(VERSION 3.12)
project(namgen)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Threads REQUIRED)
file(GLOB GENERATOR_SOURCES CONFIGURE_DEPENDS "src/*_lib.cpp")

add_executable(namgen
    src/namgen.cpp
    src/generator_registry.cpp
    src/tui.cpp
    src/markov.cpp
    src/linguistics.cpp
    src/lore.cpp
    src/http_server.cpp
    src/domain_bruteforce.cpp
    src/libnamgen.cpp
    ${GENERATOR_SOURCES}
)

target_include_directories(namgen PRIVATE src)
target_link_libraries(namgen PRIVATE Threads::Threads)

add_library(libnamgen SHARED
    src/generator_registry.cpp
    src/markov.cpp
    src/linguistics.cpp
    src/lore.cpp
    src/libnamgen.cpp
    ${GENERATOR_SOURCES}
)
set_target_properties(libnamgen PROPERTIES OUTPUT_NAME "namgen")
target_include_directories(libnamgen PRIVATE src)

install(TARGETS namgen libnamgen
    RUNTIME DESTINATION bin
    LIBRARY DESTINATION lib
    ARCHIVE DESTINATION lib
)
install(DIRECTORY assets/ DESTINATION share/namgen/assets)
install(FILES man/namgen.1 DESTINATION share/man/man1)
install(FILES completions/namgen.bash DESTINATION share/bash-completion/completions RENAME namgen)
install(FILES completions/_namgen DESTINATION share/zsh/site-functions)
install(FILES completions/namgen.fish DESTINATION share/fish/vendor_completions.d)

