#include "WebBridge.h"
#include "CGhostPlayer.h"

#include "engine/core/CBehaviorEngine.h"
#include "engine/core/CMap.h"
#include "fileio/CSaveGameController.h"
#include "graphics/GsGraphics.h"
#include "graphics/GsSprite.h"
#include <base/CInput.h>
#include <base/video/CVideoDriver.h>

#include <algorithm>
#include <cmath>
#include <cstdlib>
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
        0    // last_save_load_status
    };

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
            case IC_LEFT:   return SDLK_LEFT;
            case IC_RIGHT:  return SDLK_RIGHT;
            case IC_UP:     return SDLK_UP;
            case IC_DOWN:   return SDLK_DOWN;
            case IC_JUMP:
                if (preset == 1) return SDLK_LSHIFT;
                if (preset == 2) return SDLK_z;
                return SDLK_LCTRL;
            case IC_POGO:
                if (preset == 2) return SDLK_x;
                return SDLK_LALT;
            case IC_FIRE:   return SDLK_SPACE;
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

    bool g_pending_race_start = false;
    uint32_t g_pending_rng_seed = 0;
    int g_pending_start_level = 0;

    bool g_pending_race_reset = false;

    bool g_pending_episode_launch = false;
    int g_pending_episode = 0;

    int g_selected_difficulty = static_cast<int>(NORMAL);

    bool g_pending_save_game = false;
    int g_pending_save_slot = 0;
    std::string g_pending_save_name;

    bool g_pending_load_game = false;
    int g_pending_load_slot = 0;

    std::string g_slot_name_buf;

    // 128 pixels in CSF coordinates (1 << STC = 16 -> 128 * 16 = 2048)
    constexpr float TELEPORT_SNAP_THRESHOLD_CSF = 2048.0f;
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
}

CG_WEB_EXPORT void clear_all_remote_ghosts()
{
    g_ghosts.clear();
}

CG_WEB_EXPORT void start_race_at_level(int seconds, uint32_t rng_seed, int start_level)
{
    std::srand(rng_seed);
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
    g_telemetry.countdown_ms_remaining = std::max(0, seconds) * 1000;
}

CG_WEB_EXPORT void reset_race_to_lobby()
{
    g_pending_race_start = false;
    g_pending_race_reset = true;
    g_ghosts.clear();
    g_telemetry.countdown_ms_remaining = 0;
    WebBridge::clearGameplayState();
}

CG_WEB_EXPORT void launch_vorticon_episode(int episode)
{
    if (episode >= 1 && episode <= 3)
    {
        g_pending_episode = episode;
        g_pending_episode_launch = true;
    }
}

CG_WEB_EXPORT void set_control_preset(int preset, int apply_now)
{
    const int clamped = std::clamp(preset, 0, 2);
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

    if (!gSaveGameController.hasSaveSlot(slot))
        return 0;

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
    g_telemetry.level_id = -1;
    g_telemetry.completed_levels_mask = 0u;
    g_telemetry.items_mask = 0u;
    g_telemetry.score = 0;
    g_telemetry.lives = 3;
    g_telemetry.in_gameplay = 0u;
    g_telemetry.is_paused = 0u;
    g_telemetry.last_completed_level = -1;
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
    return g_telemetry.countdown_ms_remaining > 0;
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
    if (!map || map->getNumScrollingPlanes() <= 0)
        return;

    const int numSprites = gGraphics.getNumSprites(0);
    if (numSprites <= 0)
        return;

    const auto scroll = map->getMainScrollCoords();
    const auto visGA = gVideoDriver.mpVideoEngine->mRelativeVisGameArea;
    const SDL_Rect gameres = gVideoDriver.getGameResolution().SDLRect();

    for (const auto &kv : g_ghosts)
    {
        const CGhostPlayer &ghost = kv.second;
        if (!ghost.active || !ghost.has_position)
            continue;

        if (ghost.level_id != local_level_id)
            continue;

        if (ghost.sprite_frame < 0 || ghost.sprite_frame >= numSprites)
            continue;

        GsSprite &sprite = gGraphics.getSprite(0, ghost.sprite_frame);
        if (sprite.empty())
            continue;

        const int csfX = static_cast<int>(std::lround(ghost.render_x));
        const int csfY = static_cast<int>(std::lround(ghost.render_y));

        const int scrX = (csfX >> STC) - scroll.x;
        const int scrY = (csfY >> STC) - scroll.y;

        if (scrX >= gameres.w || scrY >= gameres.h)
            continue;

        const int showX = scrX + sprite.getXOffset();
        const int showY = scrY + sprite.getYOffset();

        int w = sprite.getWidth();
        int h = sprite.getHeight();

        if (showX + w < visGA.pos.x || showX > visGA.pos.x + visGA.dim.x + 16)
            continue;
        if (showY + h < visGA.pos.y || showY > visGA.pos.y + visGA.dim.y + 16)
            continue;

        if (showX + w > visGA.pos.x + visGA.dim.x + 16)
            w = w - ((showX + w) - (visGA.pos.x + visGA.dim.x + 16));
        if (showY + h > visGA.pos.y + visGA.dim.y + 16)
            h = h - ((showY + h) - (visGA.pos.y + visGA.dim.y + 16));

        if (w > 0 && h > 0)
        {
            sprite.drawTintedSprite(showX, showY, w, h,
                                    ghost.r, ghost.g, ghost.b, ghost.alpha);
        }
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

} // namespace WebBridge
