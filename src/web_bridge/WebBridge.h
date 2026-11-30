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
    int32_t  episode;                // +0: 1..3 when in Vorticons, 0 otherwise
    int32_t  level_id;               // +1: 0 = World Map, 1..16 = level, -1 = menu/inactive
    int32_t  x_pos;                  // +2: Local Keen CSF fixed-point X
    int32_t  y_pos;                  // +3: Local Keen CSF fixed-point Y
    int32_t  sprite_frame;           // +4: Local Keen mSpriteIdx
    int32_t  direction;              // +5: -1 = LEFT, 1 = RIGHT, -2 = UP, 2 = DOWN
    uint32_t completed_levels_mask;  // +6: Bit k = mpLevelCompleted[k] (levels 1..16)
    uint32_t items_mask;             // +7: Ep1: bit0=JOY, bit1=BAT, bit2=VAC, bit3=WHS; bit4=FINISHED; bit5=GAME_OVER; bit6=POGO
    int32_t  countdown_ms_remaining; // +8: >0 while movement is frozen for race countdown
    uint32_t in_gameplay;            // +9: 1 when inside CPlayGameVorticon, 0 otherwise
    uint32_t level_start_seq;        // +10: Increments when C++ enters a starting level/new game
    int32_t  level_start_target;     // +11: 0 = World Map, 1..16 = stage
    int32_t  score;                  // +12: Local Keen current score (inventory.score)
    int32_t  lives;                  // +13: Local Keen current lives (inventory.lives)
    uint32_t scoreboard_seq;         // +14: Increments on level completion or collectHighScoreInfo
    int32_t  last_completed_level;   // +15: 1..16 on stage clear, 0 on episode finish/gameover
    uint32_t controls_seq;           // +16: Increments whenever CInput bindings are changed/loaded
    uint32_t is_paused;              // +17: 1 when ESC menu or P pause dialog is active, 0 otherwise
    uint32_t save_load_seq;               // +18: Increments when a save or load operation completes
    int32_t  last_save_load_status;       // +19: 1=save ok, -1=save fail, 2=load ok, -2=load fail
    int32_t  last_level_enemies_killed;   // +20: Killable enemies defeated in last completed level
    int32_t  last_level_total_enemies;    // +21: Total killable enemies in last completed level
    int32_t  last_level_points_collected; // +22: Bonus points collected in last completed level
    int32_t  last_level_items_collected;  // +23: Bonus point items collected in last completed level
    int32_t  last_level_shots_fired;      // +24: Raygun shots fired in last completed level
    int32_t  last_level_lives_delta;      // +25: Net lives change in last completed level
    uint32_t level_complete_seq;          // +26: Increments only when a playable stage (1..16) completes
    int32_t  last_level_completed_id;     // +27: 1..16 stage ID of last completed level (never cleared by map transitions)
};

constexpr int MAX_PROJECTED_GHOSTS = 16;
constexpr int MAX_WM_DIM = 128;
constexpr int MAX_WM_GRID_SIZE = MAX_WM_DIM * MAX_WM_DIM;

/**
 * Projected screen-space marker for a remote ghost in the current stage/map.
 * 8 x 4-byte fields (32 bytes) for direct HEAP32 / HEAPF32 reads from JS.
 */
struct ProjectedGhostMarker
{
    int32_t player_id;   // +0: Remote player ID
    float   norm_x;      // +1: Normalized canvas X [0..1]
    float   norm_y;      // +2: Normalized canvas Y [0..1]
    int32_t on_screen;   // +3: 1 = visible on-screen, 0 = off-screen edge indicator
    float   dir_x;       // +4: Unit vector X toward off-screen ghost
    float   dir_y;       // +5: Unit vector Y toward off-screen ghost
    int32_t dist_tiles;  // +6: Approximate tile distance from viewport center
    int32_t level_id;    // +7: Level ID (0 = Overworld Map, 1..16 = Stage)
};

struct WorldMapStagePos
{
    int32_t valid;   // +0: 1 if entrance exists on world map
    float   tile_x;  // +1: Center tile X
    float   tile_y;  // +2: Center tile Y
};

struct WorldMapSnapshot
{
    int32_t          episode;    // +0: 1..3 (0 if not loaded)
    int32_t          width;      // +1: Map width in tiles (<= MAX_WM_DIM)
    int32_t          height;     // +2: Map height in tiles (<= MAX_WM_DIM)
    uint32_t         seq;        // +3: Increments each time the map snapshot updates
    WorldMapStagePos stages[17]; // +4..+54: Stage 1..16 centers (3 words each)
    WorldMapStagePos ship;       // +55..+57: Ship / main landmark center
};

extern "C" {

// State Export (C++ -> JS)
CG_WEB_EXPORT const KeenTelemetry*        get_keen_telemetry_ptr();
CG_WEB_EXPORT const ProjectedGhostMarker* get_projected_ghosts_ptr();
CG_WEB_EXPORT int32_t                     get_projected_ghost_count();
CG_WEB_EXPORT const WorldMapSnapshot*     get_world_map_snapshot_ptr();
CG_WEB_EXPORT const uint8_t*              get_world_map_grid_ptr();
CG_WEB_EXPORT int32_t  get_keen_level_id();
CG_WEB_EXPORT int32_t  get_keen_x_pos();
CG_WEB_EXPORT int32_t  get_keen_y_pos();
CG_WEB_EXPORT int32_t  get_keen_sprite_frame();
CG_WEB_EXPORT int32_t  get_keen_direction();
CG_WEB_EXPORT uint32_t get_keen_completed_levels_mask();
CG_WEB_EXPORT uint32_t get_keen_items_mask();
CG_WEB_EXPORT int32_t  get_keen_score();
CG_WEB_EXPORT int32_t  get_keen_lives();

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
CG_WEB_EXPORT void start_race_at_level(int seconds, uint32_t rng_seed, int start_level);
CG_WEB_EXPORT void freeze_for_countdown(int seconds, uint32_t rng_seed);
CG_WEB_EXPORT void set_countdown_remaining_ms(int ms);
CG_WEB_EXPORT void set_external_pause(int paused);
CG_WEB_EXPORT void reset_race_to_lobby();
CG_WEB_EXPORT void launch_vorticon_episode(int episode);
CG_WEB_EXPORT void set_game_difficulty(int difficulty);
CG_WEB_EXPORT void set_competitive_race_lock(int locked);
CG_WEB_EXPORT void set_audio_muted(int muted);

// OS-Aware Control Presets & Keybinding Sync (JS <-> C++)
CG_WEB_EXPORT void    set_control_preset(int preset, int apply_now);
CG_WEB_EXPORT int32_t get_control_keysym(int command);

// Save / Load Hooks (JS <-> C++)
CG_WEB_EXPORT int32_t     save_game_slot(int slot, const char* name);
CG_WEB_EXPORT int32_t     load_game_slot(int slot);
CG_WEB_EXPORT int32_t     has_save_slot(int slot);
CG_WEB_EXPORT int32_t     delete_save_slot(int slot);
CG_WEB_EXPORT const char* get_save_slot_name(int slot);

} // extern "C"
