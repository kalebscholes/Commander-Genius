add_library(web_bridge STATIC
    WebBridge.h
    CGhostPlayer.h
    WebBridge.cpp
)

target_include_directories(web_bridge PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}
    ${CMAKE_SOURCE_DIR}/src
    ${CMAKE_SOURCE_DIR}/GsKit
)
