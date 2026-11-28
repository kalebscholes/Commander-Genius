#pragma once

#include <cstdint>

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define CG_WEB_EXPORT EMSCRIPTEN_KEEPALIVE
#else
#define CG_WEB_EXPORT
#endif

/**
 * Shared telemetry struct readable directly from JS via Module.HEAP32 / HEAPU32
 * or individual getter exports.
 */
struct KeenTelemetry
{
    int32_t  episode;                // 1..3 when in Vorticons, 0 otherwise
    int32_t  level_id;               // 0 = World Map, 1..16 = level, -1 = menu/inactive
    int32_t  x_pos;                  // Local Keen CSF fixed-point X
    int32_t  y_pos;                  // Local Keen CSF fixed-point Y
    int32_t  sprite_frame;           // Local Keen mSpriteIdx
    int32_t  direction;              // -1 = LEFT, 1 = RIGHT, -2 = UP, 2 = DOWN
    uint32_t completed_levels_mask;  // Bit k = mpLevelCompleted[k] (levels 1..16)
    uint32_t items_mask;             // Ep1: bit0=JOY, bit1=BAT, bit2=VAC, bit3=WHS; bit4=FINISHED
    int32_t  countdown_ms_remaining; // >0 while movement is frozen for race countdown
    uint32_t in_gameplay;            // 1 when inside CPlayGameVorticon, 0 otherwise
};

extern "C" {

// State Export (C++ -> JS)
CG_WEB_EXPORT const KeenTelemetry* get_keen_telemetry_ptr();
CG_WEB_EXPORT int32_t  get_keen_level_id();
CG_WEB_EXPORT int32_t  get_keen_x_pos();
CG_WEB_EXPORT int32_t  get_keen_y_pos();
CG_WEB_EXPORT int32_t  get_keen_sprite_frame();
CG_WEB_EXPORT int32_t  get_keen_direction();
CG_WEB_EXPORT uint32_t get_keen_completed_levels_mask();
CG_WEB_EXPORT uint32_t get_keen_items_mask();

// Ghost Ingestion (JS -> C++)
CG_WEB_EXPORT void update_remote_ghost(int player_id, int level_id,
                                       int x, int y,
                                       int sprite_frame, int direction);
CG_WEB_EXPORT void set_ghost_appearance(int player_id,
                                        uint8_t r, uint8_t g, uint8_t b, uint8_t alpha);
CG_WEB_EXPORT void remove_remote_ghost(int player_id);
CG_WEB_EXPORT void clear_all_remote_ghosts();

// Race Control (JS -> C++)
CG_WEB_EXPORT void start_race_countdown(int seconds, uint32_t rng_seed);
CG_WEB_EXPORT void launch_vorticon_episode(int episode);

} // extern "C"
