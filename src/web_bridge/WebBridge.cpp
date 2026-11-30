#include "WebBridge.h"
#include "CGhostPlayer.h"

#include "engine/core/CBehaviorEngine.h"
#include "engine/core/CMap.h"
#include "fileio/CSaveGameController.h"
#include "fileio/ResourceMgmt.h"
#include "fileio/compression/CRLE.h"
#include "graphics/GsGraphics.h"
#include "graphics/GsSprite.h"
#include <base/CInput.h>
#include <base/audio/Audio.h>
#include <base/interface/FindFile.h>
#include <base/video/CVideoDriver.h>

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <functional>
#include <string>
#include <unordered_map>
#include <vector>

namespace
{
    KeenTelemetry g_telemetry = {
        0,   // episode
        -1,  // level_id
        0,   // x_pos
        0,   // y_pos
        0,   // sprite_frame
        1,   // direction
        0u,  // completed_levels_mask
        0u,  // items_mask
        0,   // countdown_ms_remaining
        0u,  // in_gameplay
        0u,  // level_start_seq
        0,   // level_start_target
        0,   // score
        3,   // lives
        0u,  // scoreboard_seq
        -1,  // last_completed_level
        0u,  // controls_seq
        0u,  // is_paused
        0u,  // save_load_seq
        0,   // last_save_load_status
        0,   // last_level_enemies_killed
        0,   // last_level_total_enemies
        0,   // last_level_points_collected
        0,   // last_level_items_collected
        0,   // last_level_shots_fired
        0,   // last_level_lives_delta
        0u,  // level_complete_seq
        -1   // last_level_completed_id
    };

    int g_level_stats_level_id = -1;
    int g_level_start_lives = 3;
    int g_level_points_collected = 0;
    int g_level_items_collected = 0;
    int g_level_shots_fired = 0;
    bool g_external_pause = false;

    struct ControlsCallbackRegistrar
    {
        ControlsCallbackRegistrar()
        {
            CInput::setControlsChangedCallback(&WebBridge::notifyControlsChanged);
        }
    };
    ControlsCallbackRegistrar g_controls_callback_registrar;

    SDL_Keycode getPresetFallbackKeysym(int preset, int command)
    {
        switch (command)
        {
            case IC_LEFT:   return preset == 3 ? SDLK_a : SDLK_LEFT;
            case IC_RIGHT:  return preset == 3 ? SDLK_d : SDLK_RIGHT;
            case IC_UP:     return preset == 3 ? SDLK_w : SDLK_UP;
            case IC_DOWN:   return preset == 3 ? SDLK_s : SDLK_DOWN;
            case IC_JUMP:
                if (preset == 1) return SDLK_LSHIFT;
                if (preset == 2) return SDLK_z;
                if (preset == 3) return SDLK_SPACE;
                return SDLK_LCTRL;
            case IC_POGO:
                if (preset == 2) return SDLK_x;
                if (preset == 3) return SDLK_j;
                return SDLK_LALT;
            case IC_FIRE:
                if (preset == 3) return SDLK_k;
                return SDLK_SPACE;
            case IC_STATUS: return SDLK_RETURN;
            case IC_BACK:   return SDLK_ESCAPE;
            default:        return SDLK_UNKNOWN;
        }
    }

    struct GhostAppearance
    {
        uint8_t r = 85;
        uint8_t g = 255;
        uint8_t b = 255;
        uint8_t alpha = 160;
    };

    std::unordered_map<int, CGhostPlayer> g_ghosts;
    std::unordered_map<int, GhostAppearance> g_appearances;
    ProjectedGhostMarker g_projected_ghosts[MAX_PROJECTED_GHOSTS] = {};
    int32_t g_projected_ghost_count = 0;

    WorldMapSnapshot g_wm_snapshot = {};
    uint8_t g_wm_grid[MAX_WM_GRID_SIZE] = {};

    bool g_pending_race_start = false;
    uint32_t g_pending_rng_seed = 0;
    int g_pending_start_level = 0;

    bool g_pending_race_reset = false;

    bool g_pending_episode_launch = false;
    int g_pending_episode = 0;

    int g_selected_difficulty = static_cast<int>(NORMAL);
    bool g_competitive_race_lock = false;

    bool g_pending_save_game = false;
    int g_pending_save_slot = 0;
    std::string g_pending_save_name;

    bool g_pending_load_game = false;
    int g_pending_load_slot = 0;

    std::string g_slot_name_buf;

    // 128 pixels in CSF coordinates (1 << STC = 16 -> 128 * 16 = 2048)
    constexpr float TELEPORT_SNAP_THRESHOLD_CSF = 2048.0f;

    void projectGamePointToCanvas(float gx, float gy,
                                  int gameW, int gameH,
                                  float &outNormX, float &outNormY)
    {
        const float safeW = static_cast<float>(std::max(1, gameW));
        const float safeH = static_cast<float>(std::max(1, gameH));
        outNormX = gx / safeW;
        outNormY = gy / safeH;

        if (!gVideoDriver.mpVideoEngine)
            return;

        const auto active = gVideoDriver.mpVideoEngine->getActiveAreaRect();
        if (active.dim.x == 0 || active.dim.y == 0)
            return;

        const float lx = static_cast<float>(active.pos.x) + outNormX * static_cast<float>(active.dim.x);
        const float ly = static_cast<float>(active.pos.y) + outNormY * static_cast<float>(active.dim.y);

#if SDL_VERSION_ATLEAST(2, 0, 0)
        if (SDL_Renderer *ren = gVideoDriver.Renderer())
        {
            int outW = 0;
            int outH = 0;
            if (SDL_GetRendererOutputSize(ren, &outW, &outH) == 0 && outW > 0 && outH > 0)
            {
                float sx = 1.0f;
                float sy = 1.0f;
                SDL_Rect vp{0, 0, 0, 0};
                SDL_RenderGetScale(ren, &sx, &sy);
                SDL_RenderGetViewport(ren, &vp);
                outNormX = ((lx + static_cast<float>(vp.x)) * sx) / static_cast<float>(outW);
                outNormY = ((ly + static_cast<float>(vp.y)) * sy) / static_cast<float>(outH);
            }
        }
#endif
    }
} // namespace

void CGhostPlayer::updateTarget(int new_level_id,
                                int new_x,
                                int new_y,
                                int new_sprite_frame,
                                int new_direction)
{
    const float fx = static_cast<float>(new_x);
    const float fy = static_cast<float>(new_y);

    const bool level_changed = (level_id != new_level_id);
    const float dx = std::fabs(fx - render_x);
    const float dy = std::fabs(fy - render_y);
    const bool large_jump = (dx > TELEPORT_SNAP_THRESHOLD_CSF || dy > TELEPORT_SNAP_THRESHOLD_CSF);

    level_id = new_level_id;
    sprite_frame = new_sprite_frame;
    direction = new_direction;
    active = true;

    if (!has_position || level_changed || large_jump)
    {
        prev_x = target_x = render_x = fx;
        prev_y = target_y = render_y = fy;
        interp_elapsed_ms = interp_duration_ms;
        has_position = true;
    }
    else
    {
        prev_x = render_x;
        prev_y = render_y;
        target_x = fx;
        target_y = fy;
        interp_elapsed_ms = 0.0f;
    }
}

void CGhostPlayer::stepInterpolation(float delta_ms)
{
    if (!active || !has_position)
        return;

    if (interp_duration_ms <= 0.0f)
    {
        render_x = target_x;
        render_y = target_y;
        return;
    }

    interp_elapsed_ms = std::min(interp_elapsed_ms + delta_ms, interp_duration_ms);
    const float t = std::clamp(interp_elapsed_ms / interp_duration_ms, 0.0f, 1.0f);
    render_x = prev_x + (target_x - prev_x) * t;
    render_y = prev_y + (target_y - prev_y) * t;
}

extern "C" {

CG_WEB_EXPORT const KeenTelemetry* get_keen_telemetry_ptr()
{
    return &g_telemetry;
}

CG_WEB_EXPORT const ProjectedGhostMarker* get_projected_ghosts_ptr()
{
    return g_projected_ghosts;
}

CG_WEB_EXPORT int32_t get_projected_ghost_count()
{
    return g_projected_ghost_count;
}

CG_WEB_EXPORT const WorldMapSnapshot* get_world_map_snapshot_ptr()
{
    return &g_wm_snapshot;
}

CG_WEB_EXPORT const uint8_t* get_world_map_grid_ptr()
{
    return g_wm_grid;
}

CG_WEB_EXPORT int32_t get_keen_level_id()
{
    return g_telemetry.level_id;
}

CG_WEB_EXPORT int32_t get_keen_x_pos()
{
    return g_telemetry.x_pos;
}

CG_WEB_EXPORT int32_t get_keen_y_pos()
{
    return g_telemetry.y_pos;
}

CG_WEB_EXPORT int32_t get_keen_sprite_frame()
{
    return g_telemetry.sprite_frame;
}

CG_WEB_EXPORT int32_t get_keen_direction()
{
    return g_telemetry.direction;
}

CG_WEB_EXPORT uint32_t get_keen_completed_levels_mask()
{
    return g_telemetry.completed_levels_mask;
}

CG_WEB_EXPORT uint32_t get_keen_items_mask()
{
    return g_telemetry.items_mask;
}

CG_WEB_EXPORT int32_t get_keen_score()
{
    return g_telemetry.score;
}

CG_WEB_EXPORT int32_t get_keen_lives()
{
    return g_telemetry.lives;
}

CG_WEB_EXPORT void update_remote_ghost(int player_id, int level_id,
                                       int x, int y,
                                       int sprite_frame, int direction)
{
    auto &ghost = g_ghosts[player_id];
    ghost.player_id = player_id;

    auto it = g_appearances.find(player_id);
    if (it != g_appearances.end())
    {
        ghost.r = it->second.r;
        ghost.g = it->second.g;
        ghost.b = it->second.b;
        ghost.alpha = it->second.alpha;
    }

    ghost.updateTarget(level_id, x, y, sprite_frame, direction);
}

CG_WEB_EXPORT void set_ghost_appearance(int player_id,
                                        uint8_t r, uint8_t g, uint8_t b, uint8_t alpha)
{
    g_appearances[player_id] = GhostAppearance{r, g, b, alpha};

    auto it = g_ghosts.find(player_id);
    if (it != g_ghosts.end())
    {
        it->second.r = r;
        it->second.g = g;
        it->second.b = b;
        it->second.alpha = alpha;
    }
}

CG_WEB_EXPORT void remove_remote_ghost(int player_id)
{
    g_ghosts.erase(player_id);
    g_appearances.erase(player_id);
    int32_t writeIdx = 0;
    for (int32_t i = 0; i < g_projected_ghost_count; ++i)
    {
        if (g_projected_ghosts[i].player_id != player_id)
        {
            g_projected_ghosts[writeIdx++] = g_projected_ghosts[i];
        }
    }
    g_projected_ghost_count = writeIdx;
}

CG_WEB_EXPORT void clear_all_remote_ghosts()
{
    g_ghosts.clear();
    g_projected_ghost_count = 0;
}

CG_WEB_EXPORT void start_race_at_level(int seconds, uint32_t rng_seed, int start_level)
{
    std::srand(rng_seed);
    g_external_pause = false;
    g_telemetry.countdown_ms_remaining = std::max(0, seconds) * 1000;
    g_pending_rng_seed = rng_seed;
    g_pending_start_level = std::clamp(start_level, 0, 16);
    g_pending_race_start = true;
}

CG_WEB_EXPORT void start_race_countdown(int seconds, uint32_t rng_seed)
{
    start_race_at_level(seconds, rng_seed, 0);
}

CG_WEB_EXPORT void freeze_for_countdown(int seconds, uint32_t rng_seed)
{
    std::srand(rng_seed);
    g_external_pause = false;
    g_telemetry.countdown_ms_remaining = std::max(0, seconds) * 1000;
}

CG_WEB_EXPORT void set_countdown_remaining_ms(int ms)
{
    g_telemetry.countdown_ms_remaining = std::max(0, ms);
}

CG_WEB_EXPORT void set_external_pause(int paused)
{
    g_external_pause = (paused != 0);
}

CG_WEB_EXPORT void reset_race_to_lobby()
{
    g_pending_race_start = false;
    g_pending_race_reset = true;
    g_ghosts.clear();
    g_external_pause = false;
    g_telemetry.countdown_ms_remaining = 0;
    WebBridge::clearGameplayState();
}

CG_WEB_EXPORT void launch_vorticon_episode(int episode)
{
    if (episode >= 1 && episode <= 3)
    {
        g_external_pause = false;
        g_pending_episode = episode;
        g_pending_episode_launch = true;
    }
}

CG_WEB_EXPORT void set_control_preset(int preset, int apply_now)
{
    const int clamped = std::clamp(preset, 0, 3);
    CInput::setControlsChangedCallback(&WebBridge::notifyControlsChanged);
    CInput::setDefaultControlPreset(clamped);

    if (apply_now != 0 && CInput::isInitialized())
    {
        gInput.applyControlPreset(0, clamped);
        gInput.saveControlconfig("");
    }
    else
    {
        g_telemetry.controls_seq++;
    }
}

CG_WEB_EXPORT int32_t get_control_keysym(int command)
{
    if (CInput::isInitialized())
    {
        return static_cast<int32_t>(gInput.getKeyboardCommand(0, command));
    }
    return static_cast<int32_t>(getPresetFallbackKeysym(CInput::getDefaultControlPreset(), command));
}

CG_WEB_EXPORT void set_game_difficulty(int difficulty)
{
    const int clamped = std::clamp(difficulty, static_cast<int>(EASY), static_cast<int>(ELITE));
    g_selected_difficulty = clamped;
    gBehaviorEngine.mDifficulty = static_cast<Difficulty>(clamped);
}

CG_WEB_EXPORT void set_competitive_race_lock(int locked)
{
    g_competitive_race_lock = (locked != 0);
}

CG_WEB_EXPORT void set_audio_muted(int muted)
{
    gAudio.setMuted(muted != 0);
}

CG_WEB_EXPORT int32_t save_game_slot(int slot, const char* name)
{
    if (slot < 1 || slot > gSaveGameController.getMaxNumofSaveSlots())
        return 0;

    g_pending_save_slot = slot;
    if (name && name[0] != '\0')
    {
        g_pending_save_name = name;
    }
    else
    {
        g_pending_save_name = "SLOT " + std::to_string(slot);
    }
    g_pending_save_game = true;
    return 1;
}

CG_WEB_EXPORT int32_t load_game_slot(int slot)
{
    if (slot < 1 || slot > gSaveGameController.getMaxNumofSaveSlots())
        return 0;

    g_telemetry.countdown_ms_remaining = 0;
    g_pending_load_slot = slot;
    g_pending_load_game = true;
    return 1;
}

CG_WEB_EXPORT int32_t has_save_slot(int slot)
{
    return gSaveGameController.hasSaveSlot(slot) ? 1 : 0;
}

CG_WEB_EXPORT int32_t delete_save_slot(int slot)
{
    return gSaveGameController.deleteSaveSlot(slot) ? 1 : 0;
}

CG_WEB_EXPORT const char* get_save_slot_name(int slot)
{
    g_slot_name_buf.clear();
    if (slot < 1 || slot > gSaveGameController.getMaxNumofSaveSlots())
        return "";

    std::vector<std::string> slots;
    if (!gSaveGameController.readSlotList(slots))
        return "";

    const size_t idx = static_cast<size_t>(slot - 1);
    if (idx < slots.size())
    {
        g_slot_name_buf = slots[idx];
    }
    return g_slot_name_buf.c_str();
}

} // extern "C"

namespace WebBridge
{

void publishLocalState(int episode,
                       int level_id,
                       int x_pos,
                       int y_pos,
                       int sprite_frame,
                       int direction,
                       uint32_t completed_levels_mask,
                       uint32_t items_mask,
                       int score,
                       int lives,
                       bool in_gameplay)
{
    g_telemetry.episode = episode;
    g_telemetry.level_id = level_id;
    g_telemetry.x_pos = x_pos;
    g_telemetry.y_pos = y_pos;
    g_telemetry.sprite_frame = sprite_frame;
    g_telemetry.direction = direction;
    g_telemetry.completed_levels_mask = completed_levels_mask;
    g_telemetry.items_mask = items_mask;
    g_telemetry.score = score;
    g_telemetry.lives = lives;
    g_telemetry.in_gameplay = in_gameplay ? 1u : 0u;
}

void clearGameplayState()
{
    g_external_pause = false;
    g_telemetry.level_id = -1;
    g_telemetry.completed_levels_mask = 0u;
    g_telemetry.items_mask = 0u;
    g_telemetry.score = 0;
    g_telemetry.lives = 3;
    g_telemetry.in_gameplay = 0u;
    g_telemetry.is_paused = 0u;
    g_telemetry.last_completed_level = -1;
    g_projected_ghost_count = 0;
}

void clearProjectedGhosts()
{
    g_projected_ghost_count = 0;
}

namespace
{
    void buildWorldMapFromPlanes(int episode,
                                 int w,
                                 int h,
                                 const std::function<uint16_t(int, int)> &getVisualTile,
                                 const std::function<uint16_t(int, int)> &getInfoTile)
    {
        if (w <= 0 || h <= 0)
            return;

        const int clampedW = std::min(w, MAX_WM_DIM);
        const int clampedH = std::min(h, MAX_WM_DIM);

        WorldMapSnapshot next = {};
        next.episode = episode;
        next.width = clampedW;
        next.height = clampedH;
        next.seq = g_wm_snapshot.seq + 1;

        std::memset(g_wm_grid, 0, sizeof(g_wm_grid));

        float stageSumX[17] = {};
        float stageSumY[17] = {};
        int stageCounts[17] = {};
        float shipSumX = 0.0f;
        float shipSumY = 0.0f;
        int shipCount = 0;

        const auto &tileProps = gBehaviorEngine.getTileProperties();

        for (int ty = 0; ty < clampedH; ++ty)
        {
            for (int tx = 0; tx < clampedW; ++tx)
            {
                const uint16_t vis = getVisualTile(tx, ty);
                const uint16_t info = getInfoTile(tx, ty);
                uint8_t cell = 0;

                if (info >= 1 && info <= 16)
                {
                    cell = static_cast<uint8_t>(100 + info);
                    stageSumX[info] += static_cast<float>(tx);
                    stageSumY[info] += static_cast<float>(ty);
                    stageCounts[info]++;
                }
                else if (info == 20)
                {
                    cell = 2; // Ship / Rocket landmark
                    shipSumX += static_cast<float>(tx);
                    shipSumY += static_cast<float>(ty);
                    shipCount++;
                }
                else if (info > 20 && info < 255)
                {
                    cell = 3; // Teleporter / special landmark
                }
                else
                {
                    bool blocked = false;
                    if (vis < tileProps.size())
                    {
                        const auto &tp = tileProps[vis];
                        blocked = (tp.bup != 0 || tp.bdown != 0 || tp.bleft != 0 || tp.bright != 0);
                    }
                    cell = blocked ? 0 : 1;
                }

                g_wm_grid[ty * clampedW + tx] = cell;
            }
        }

        for (int lvl = 1; lvl <= 16; ++lvl)
        {
            if (stageCounts[lvl] > 0)
            {
                next.stages[lvl].valid = 1;
                next.stages[lvl].tile_x = stageSumX[lvl] / static_cast<float>(stageCounts[lvl]);
                next.stages[lvl].tile_y = stageSumY[lvl] / static_cast<float>(stageCounts[lvl]);
            }
        }

        if (shipCount > 0)
        {
            next.ship.valid = 1;
            next.ship.tile_x = shipSumX / static_cast<float>(shipCount);
            next.ship.tile_y = shipSumY / static_cast<float>(shipCount);
        }

        g_wm_snapshot = next;
    }
} // namespace

void loadWorldMapSnapshot(int episode, const std::string &dataPath)
{
    if (episode < 1 || episode > 3)
        return;

    const std::string levelname = "level80.ck" + std::to_string(episode);
    std::ifstream mapFile;
    const std::string resPath = getResourceFilename(levelname, dataPath, true, false);
    if (!OpenGameFileR(mapFile, resPath, std::ios::binary))
        return;

    mapFile.seekg(0, std::ios::beg);
    std::vector<Uint8> compdata;
    while (!mapFile.eof())
    {
        const int ch = mapFile.get();
        if (ch == EOF)
            break;
        compdata.push_back(static_cast<Uint8>(ch));
    }
    mapFile.close();

    if (compdata.size() < 16)
        return;

    std::vector<Uint16> planeitems;
    CRLE rle;
    rle.expandSwapped(planeitems, compdata, 0xFEFE);

    if (planeitems.size() < 18)
        return;

    const int w = static_cast<int>(planeitems[1]);
    const int h = static_cast<int>(planeitems[2]);
    const unsigned int planesize = static_cast<unsigned int>(planeitems[8]) / 2u;
    if (w <= 0 || h <= 0 || planesize == 0)
        return;

    const size_t p0Offset = 17u;
    const size_t p1Offset = 17u + planesize;

    buildWorldMapFromPlanes(
        episode,
        w,
        h,
        [&](int tx, int ty) -> uint16_t {
            const size_t idx = p0Offset + static_cast<size_t>(ty) * static_cast<size_t>(w) + static_cast<size_t>(tx);
            return (idx < planeitems.size()) ? planeitems[idx] : 0u;
        },
        [&](int tx, int ty) -> uint16_t {
            const size_t idx = p1Offset + static_cast<size_t>(ty) * static_cast<size_t>(w) + static_cast<size_t>(tx);
            return (idx < planeitems.size()) ? planeitems[idx] : 0u;
        });
}

void captureWorldMap(int episode, const std::shared_ptr<CMap> &map)
{
    if (!map || !map->m_worldmap || map->m_width == 0 || map->m_height == 0)
        return;

    buildWorldMapFromPlanes(
        episode,
        static_cast<int>(map->m_width),
        static_cast<int>(map->m_height),
        [&](int tx, int ty) -> uint16_t {
            return map->at(tx, ty);
        },
        [&](int tx, int ty) -> uint16_t {
            return map->getObjectat(static_cast<Uint16>(tx), static_cast<Uint16>(ty));
        });
}

void tickCountdown(float delta_ms)
{
    if (g_telemetry.countdown_ms_remaining > 0)
    {
        int32_t dec = static_cast<int32_t>(std::lround(delta_ms));
        if (dec <= 0) dec = 1;
        g_telemetry.countdown_ms_remaining = std::max(0, g_telemetry.countdown_ms_remaining - dec);
    }
}

bool isMovementFrozen()
{
    return g_telemetry.countdown_ms_remaining > 0 || g_external_pause;
}

void stepGhosts(float delta_ms)
{
    for (auto &kv : g_ghosts)
    {
        kv.second.stepInterpolation(delta_ms);
    }
}

void drawGhosts(const std::shared_ptr<CMap> &map, int local_level_id)
{
    g_projected_ghost_count = 0;

    if (!map || map->getNumScrollingPlanes() <= 0)
        return;

    const int numSprites = gGraphics.getNumSprites(0);
    const auto scroll = map->getMainScrollCoords();
    const auto visGA = gVideoDriver.mpVideoEngine->mRelativeVisGameArea;
    const SDL_Rect gameres = gVideoDriver.getGameResolution().SDLRect();
    if (gameres.w <= 0 || gameres.h <= 0)
        return;

    // Project active game viewport corners into normalized [0..1] canvas coordinates
    float boxMinX = 0.0f, boxMinY = 0.0f;
    float boxMaxX = 1.0f, boxMaxY = 1.0f;
    projectGamePointToCanvas(0.0f, 0.0f, gameres.w, gameres.h, boxMinX, boxMinY);
    projectGamePointToCanvas(static_cast<float>(gameres.w), static_cast<float>(gameres.h),
                             gameres.w, gameres.h, boxMaxX, boxMaxY);

    const float boxW = std::max(0.01f, boxMaxX - boxMinX);
    const float boxH = std::max(0.01f, boxMaxY - boxMinY);
    const float boxCx = boxMinX + boxW * 0.5f;
    const float boxCy = boxMinY + boxH * 0.5f;

    // Inset bounds for off-screen edge indicators so pills never clip against the CRT border
    const float edgeMinX = boxMinX + boxW * 0.09f;
    const float edgeMaxX = boxMaxX - boxW * 0.09f;
    const float edgeMinY = boxMinY + boxH * 0.08f;
    const float edgeMaxY = boxMaxY - boxH * 0.08f;

    const float screenCenterX = static_cast<float>(gameres.w) * 0.5f;
    const float screenCenterY = static_cast<float>(gameres.h) * 0.5f;

    for (const auto &kv : g_ghosts)
    {
        const CGhostPlayer &ghost = kv.second;
        if (!ghost.active || !ghost.has_position)
            continue;

        const bool sameLevel = (ghost.level_id == local_level_id);
        const bool pinnedToWorldMapStage =
            (!sameLevel &&
             local_level_id == 0 &&
             ghost.level_id >= 1 &&
             ghost.level_id <= 16 &&
             g_wm_snapshot.width > 0 &&
             g_wm_snapshot.stages[ghost.level_id].valid != 0);

        if (!sameLevel && !pinnedToWorldMapStage)
            continue;

        int scrX = 0;
        int scrY = 0;
        int showX = 0;
        int showY = 0;
        int origW = 16;
        int origH = (local_level_id == 0) ? 16 : 24;

        if (sameLevel)
        {
            const int csfX = static_cast<int>(std::lround(ghost.render_x));
            const int csfY = static_cast<int>(std::lround(ghost.render_y));
            scrX = (csfX >> STC) - scroll.x;
            scrY = (csfY >> STC) - scroll.y;
            showX = scrX;
            showY = scrY;

            GsSprite *spritePtr = nullptr;
            if (numSprites > 0 && ghost.sprite_frame >= 0 && ghost.sprite_frame < numSprites)
            {
                GsSprite &candidate = gGraphics.getSprite(0, ghost.sprite_frame);
                if (!candidate.empty())
                {
                    spritePtr = &candidate;
                    showX = scrX + candidate.getXOffset();
                    showY = scrY + candidate.getYOffset();
                    origW = std::max(1, static_cast<int>(candidate.getWidth()));
                    origH = std::max(1, static_cast<int>(candidate.getHeight()));
                }
            }

            // Draw translucent tinted Keen sprite when visible inside the viewport
            if (spritePtr != nullptr && scrX < gameres.w && scrY < gameres.h)
            {
                int drawW = origW;
                int drawH = origH;

                const bool insideVis =
                    (showX + drawW >= visGA.pos.x) &&
                    (showX <= visGA.pos.x + visGA.dim.x + 16) &&
                    (showY + drawH >= visGA.pos.y) &&
                    (showY <= visGA.pos.y + visGA.dim.y + 16);

                if (insideVis)
                {
                    if (showX + drawW > visGA.pos.x + visGA.dim.x + 16)
                        drawW -= ((showX + drawW) - (visGA.pos.x + visGA.dim.x + 16));
                    if (showY + drawH > visGA.pos.y + visGA.dim.y + 16)
                        drawH -= ((showY + drawH) - (visGA.pos.y + visGA.dim.y + 16));

                    if (drawW > 0 && drawH > 0)
                    {
                        spritePtr->drawTintedSprite(showX, showY, drawW, drawH,
                                                    ghost.r, ghost.g, ghost.b, ghost.alpha);
                    }
                }
            }
        }
        else
        {
            // Local player is on the Overworld Map; pin remote player onto the entrance of the stage they're in
            const auto &st = g_wm_snapshot.stages[ghost.level_id];
            scrX = static_cast<int>(std::lround(st.tile_x * 16.0f)) - scroll.x;
            scrY = static_cast<int>(std::lround(st.tile_y * 16.0f)) - scroll.y;
            showX = scrX;
            showY = scrY;
            origW = 16;
            origH = 16;
        }

        // Project marker for the web overlay (on-screen above head/entrance or off-screen edge badge)
        if (g_projected_ghost_count >= MAX_PROJECTED_GHOSTS)
            continue;

        const float anchorX = static_cast<float>(showX) + static_cast<float>(origW) * 0.5f;
        const float headY = static_cast<float>(showY);
        const float centerY = static_cast<float>(showY) + static_cast<float>(origH) * 0.5f;

        const bool isOnScreen =
            (showX + origW > 0) &&
            (showX < gameres.w) &&
            (showY + origH > 0) &&
            (showY < gameres.h);

        ProjectedGhostMarker &marker = g_projected_ghosts[g_projected_ghost_count++];
        marker.player_id = ghost.player_id;
        marker.level_id = ghost.level_id;

        if (isOnScreen)
        {
            float nx = 0.5f;
            float ny = 0.5f;
            projectGamePointToCanvas(anchorX, headY, gameres.w, gameres.h, nx, ny);
            marker.norm_x = std::clamp(nx, boxMinX + boxW * 0.04f, boxMaxX - boxW * 0.04f);
            marker.norm_y = std::clamp(ny, boxMinY + boxH * 0.09f, boxMaxY - boxH * 0.04f);
            marker.on_screen = 1;
            marker.dir_x = 0.0f;
            marker.dir_y = 0.0f;
            marker.dist_tiles = 0;
        }
        else
        {
            const float dx = anchorX - screenCenterX;
            const float dy = centerY - screenCenterY;
            const float len = std::hypot(dx, dy);
            const float ux = (len > 0.001f) ? (dx / len) : 1.0f;
            const float uy = (len > 0.001f) ? (dy / len) : 0.0f;

            // Scale direction into normalized canvas aspect so ray points accurately to off-screen target
            const float dirCanvasX = ux * boxW;
            const float dirCanvasY = uy * boxH;

            float tx = 1e9f;
            if (std::fabs(dirCanvasX) > 1e-5f)
            {
                tx = (dirCanvasX > 0.0f) ? ((edgeMaxX - boxCx) / dirCanvasX)
                                         : ((edgeMinX - boxCx) / dirCanvasX);
            }
            float ty = 1e9f;
            if (std::fabs(dirCanvasY) > 1e-5f)
            {
                ty = (dirCanvasY > 0.0f) ? ((edgeMaxY - boxCy) / dirCanvasY)
                                         : ((edgeMinY - boxCy) / dirCanvasY);
            }
            const float t = std::max(0.0f, std::min(tx, ty));

            marker.norm_x = std::clamp(boxCx + dirCanvasX * t, edgeMinX, edgeMaxX);
            marker.norm_y = std::clamp(boxCy + dirCanvasY * t, edgeMinY, edgeMaxY);
            marker.on_screen = 0;
            marker.dir_x = ux;
            marker.dir_y = uy;
            marker.dist_tiles = std::max(1, static_cast<int>(std::lround(len / 16.0f)));
        }
    }

    if (g_projected_ghost_count > 1)
    {
        std::sort(g_projected_ghosts, g_projected_ghosts + g_projected_ghost_count,
                  [](const ProjectedGhostMarker &a, const ProjectedGhostMarker &b) {
                      return a.player_id < b.player_id;
                  });
    }
}

bool consumePendingRaceStart(uint32_t &out_seed, int &out_start_level)
{
    if (!g_pending_race_start)
        return false;

    g_pending_race_start = false;
    out_seed = g_pending_rng_seed;
    out_start_level = g_pending_start_level;
    return true;
}

bool consumePendingRaceReset()
{
    if (!g_pending_race_reset)
        return false;

    g_pending_race_reset = false;
    return true;
}

bool consumePendingEpisodeLaunch(int &out_episode)
{
    if (!g_pending_episode_launch)
        return false;

    g_pending_episode_launch = false;
    out_episode = g_pending_episode;
    return true;
}

int getSelectedDifficulty()
{
    return g_selected_difficulty;
}

bool consumePendingSaveGame(int &out_slot, std::string &out_name)
{
    if (!g_pending_save_game)
        return false;

    g_pending_save_game = false;
    out_slot = g_pending_save_slot;
    out_name = g_pending_save_name;
    return true;
}

bool consumePendingLoadGame(int &out_slot)
{
    if (!g_pending_load_game)
        return false;

    g_pending_load_game = false;
    out_slot = g_pending_load_slot;
    return true;
}

void notifySaveLoadEvent(bool is_load, bool success)
{
    if (is_load)
    {
        g_telemetry.last_save_load_status = success ? 2 : -2;
    }
    else
    {
        g_telemetry.last_save_load_status = success ? 1 : -1;
    }
    g_telemetry.save_load_seq++;
}

void setPausedState(bool paused)
{
    g_telemetry.is_paused = paused ? 1u : 0u;
}

bool isCompetitiveRaceLocked()
{
    return g_competitive_race_lock;
}

void notifyLevelStartFromGame(int level_id)
{
    g_telemetry.level_start_target = std::clamp(level_id, 0, 16);
    g_telemetry.level_start_seq++;
}

void notifyScoreboardEvent(int completed_level, int score, bool is_game_over)
{
    g_telemetry.score = score;
    g_telemetry.last_completed_level = completed_level;
    if (is_game_over)
    {
        g_telemetry.items_mask |= (1u << 5);
    }
    g_telemetry.scoreboard_seq++;
}

void notifyControlsChanged()
{
    g_telemetry.controls_seq++;
}

void resetLevelStats(int level_id, int start_lives)
{
    g_level_stats_level_id = level_id;
    g_level_start_lives = start_lives;
    g_level_points_collected = 0;
    g_level_items_collected = 0;
    g_level_shots_fired = 0;
}

void notifyShotFired()
{
    if (g_level_stats_level_id > 0)
    {
        g_level_shots_fired++;
    }
}

void notifyBonusCollected(int points)
{
    if (g_level_stats_level_id > 0 && points > 0)
    {
        g_level_points_collected += points;
        g_level_items_collected++;
    }
}

void notifyLevelCompletedStats(int level_id, int enemies_killed, int total_enemies, int final_lives)
{
    g_telemetry.last_level_enemies_killed = std::max(0, enemies_killed);
    g_telemetry.last_level_total_enemies = std::max(g_telemetry.last_level_enemies_killed, total_enemies);
    g_telemetry.last_level_points_collected = (g_level_stats_level_id == level_id) ? g_level_points_collected : 0;
    g_telemetry.last_level_items_collected = (g_level_stats_level_id == level_id) ? g_level_items_collected : 0;
    g_telemetry.last_level_shots_fired = (g_level_stats_level_id == level_id) ? g_level_shots_fired : 0;
    g_telemetry.last_level_lives_delta = (g_level_stats_level_id == level_id) ? (final_lives - g_level_start_lives) : 0;
    g_telemetry.last_level_completed_id = level_id;
    g_telemetry.level_complete_seq++;
    g_level_stats_level_id = -1;
}

} // namespace WebBridge
