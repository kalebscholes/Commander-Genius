#pragma once

#include <cstdint>
#include <memory>
#include <string>

class CMap;

struct CGhostPlayer
{
    int player_id = 0;
    int level_id = -1;

    float prev_x = 0.0f;
    float prev_y = 0.0f;
    float target_x = 0.0f;
    float target_y = 0.0f;
    float render_x = 0.0f;
    float render_y = 0.0f;

    float interp_elapsed_ms = 0.0f;
    float interp_duration_ms = 40.0f; // 25 Hz network tick interval

    int sprite_frame = 0;
    int direction = 1;

    uint8_t r = 85;
    uint8_t g = 255;
    uint8_t b = 255;
    uint8_t alpha = 160;

    bool active = false;
    bool has_position = false;

    void updateTarget(int new_level_id, int new_x, int new_y, int new_sprite_frame, int new_direction);
    void stepInterpolation(float delta_ms);
};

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
                           bool in_gameplay);

    void clearGameplayState();

    void tickCountdown(float delta_ms);
    bool isMovementFrozen();

    void stepGhosts(float delta_ms);
    void drawGhosts(const std::shared_ptr<CMap> &map, int local_level_id);
    void clearProjectedGhosts();
    void loadWorldMapSnapshot(int episode, const std::string &dataPath);
    void captureWorldMap(int episode, const std::shared_ptr<CMap> &map);

    bool consumePendingRaceStart(uint32_t &out_seed, int &out_start_level);
    bool consumePendingRaceReset();
    bool consumePendingEpisodeLaunch(int &out_episode);

    int  getSelectedDifficulty();
    bool consumePendingSaveGame(int &out_slot, std::string &out_name);
    bool consumePendingLoadGame(int &out_slot);
    void notifySaveLoadEvent(bool is_load, bool success);

    void setPausedState(bool paused);
    bool isCompetitiveRaceLocked();
    void notifyLevelStartFromGame(int level_id);
    void notifyScoreboardEvent(int completed_level, int score, bool is_game_over);
    void notifyControlsChanged();
    void resetLevelStats(int level_id, int start_lives);
    void notifyShotFired();
    void notifyBonusCollected(int points);
    void notifyLevelCompletedStats(int level_id, int enemies_killed, int total_enemies, int final_lives);
}
