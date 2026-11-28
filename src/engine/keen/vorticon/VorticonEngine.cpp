#include <base/GsLogging.h>
#include <base/GsTimer.h>
#include <base/GsApp.h>
#include <base/interface/StringUtils.h>
#include <base/CInput.h>
#include <base/audio/Audio.h>

#include <widgets/GsMenuController.h>
#include <base/GsArguments.h>
#include <base/video/CVideoDriver.h>

#include "engine/core/CResourceLoader.h"
#include "engine/core/CBehaviorEngine.h"
#include "engine/core/menu/MainMenu.h"
#include "engine/core/menu/SelectionMenu.h"
#include "engine/core/menu/ControlSettings.h"
#include "engine/core/menu/CHelpMenu.h"
#include "fileio/CPatcher.h"
#include "fileio/CSaveGameController.h"
#include "engine/core/CMessages.h"
#include "VorticonEngine.h"

#include "CHelp.h"
#include "CStory.h"
#include "COrderingInfo.h"
#include "CAbout.h"
#include "CCredits.h"
#include "CPreviews.h"

#include "CPassiveVort.h"
#include "CAudioVorticon.h"

#include "playgame/CPlayGameVorticon.h"

#include <fileio/KeenFiles.h>
#include "web_bridge/CGhostPlayer.h"

#include <algorithm>
#include <cstdlib>

namespace vorticon
{


bool setupAudio()
{
    CAudioVorticon *audio = new CAudioVorticon;

    gMusicPlayer.setIMFLoadTrackCallback(imfMusicTrackloader);

    if(audio->loadSoundData(0))
    {
        gAudio.setupSoundData(audio->sndSlotMap, audio);
        return true;
    }

    return false;
}

VorticonEngine::VorticonEngine(const bool openedGamePlay,
               const int ep,
               const std::string &dataPath) :
KeenEngine(openedGamePlay, ep, dataPath),
mEp(ep)
{}


namespace
{
    bool g_bridge_initiated_playgame = false;
}

void VorticonEngine::ponder(const float deltaT)
{
    if(WebBridge::consumePendingRaceReset())
    {
        mpInfoScene = nullptr;
        gBehaviorEngine.setPause(false);
        gMenuController.lock(false);
        gMenuController.hide(false);
        gMenuController.clearMenuStack();
        gEventManager.add( new CloseAllMenusEvent() );
        WebBridge::clearGameplayState();
        if(mOpenedGamePlay)
        {
            mOpenedGamePlay = false;
            gEventManager.add( new GMSwitchToPassiveMode() );
            return;
        }
    }

    uint32_t raceSeed = 0;
    int startLevel = 0;
    if(WebBridge::consumePendingRaceStart(raceSeed, startLevel))
    {
        std::srand(raceSeed);
        mpInfoScene = nullptr;
        gBehaviorEngine.setPause(false);
        gMenuController.lock(false);
        gMenuController.hide(false);
        gMenuController.clearMenuStack();
        gBehaviorEngine.setNumPlayers(1);
        gBehaviorEngine.mDifficulty = static_cast<Difficulty>(WebBridge::getSelectedDifficulty());
        const int targetLevel = (startLevel >= 1 && startLevel <= 16) ? startLevel : WORLD_MAP_LEVEL_VORTICON;
        g_bridge_initiated_playgame = true;
        gEventManager.add( new GMSwitchToPlayGameMode(mEp, mDataPath, targetLevel) );
    }

    int saveSlot = 0;
    std::string saveName;
    if(WebBridge::consumePendingSaveGame(saveSlot, saveName))
    {
        if(mOpenedGamePlay)
        {
            gSaveGameController.setGameDirectory(mDataPath);
            gSaveGameController.setEpisode(mEp);
            gSaveGameController.prepareSaveGame(saveSlot, saveName);
        }
        else
        {
            WebBridge::notifySaveLoadEvent(false, false);
        }
    }

    int loadSlot = 0;
    if(WebBridge::consumePendingLoadGame(loadSlot))
    {
        gSaveGameController.setGameDirectory(mDataPath);
        gSaveGameController.setEpisode(mEp);
        if(gSaveGameController.hasSaveSlot(loadSlot))
        {
            mpInfoScene = nullptr;
            gBehaviorEngine.setPause(false);
            gMenuController.lock(false);
            gMenuController.hide(false);
            gMenuController.clearMenuStack();
            gSaveGameController.prepareLoadGame(loadSlot);
        }
        else
        {
            WebBridge::notifySaveLoadEvent(true, false);
        }
    }

    if(gMenuController.active() || gBehaviorEngine.paused())
    {
        WebBridge::setPausedState(true);
    }
    else if(!mOpenedGamePlay)
    {
        WebBridge::setPausedState(false);
    }

    if( mpInfoScene )
    {
        mpInfoScene->ponder();
        if( mpInfoScene->destroyed() )
        {
            mpInfoScene->teardown();
            mpInfoScene = nullptr;
            gInput.flushAll();
            gMenuController.lock(false);
            gMenuController.hide(false);
        }
    }
    else
    {
        KeenEngine::ponder(deltaT);
    }
}

void VorticonEngine::render()
{
    if(mpInfoScene)
    {
        mpInfoScene->render();
    }
    else
    {
        KeenEngine::render();
    }
}


void VorticonEngine::openMainMenu()
{
    if( !gMenuController.empty() )
        return;

    gMusicPlayer.pause();

    #if defined (SINGLEPLAYER)
    const bool singlePlayer = true;
    #else
    const bool singlePlayer = false;
    #endif

    gEventManager.add( new OpenMenuEvent(
                           new MainMenu(mOpenedGamePlay,
                                        Style::VORTICON,
                                        singlePlayer, "Vorticon") ) );
}


///
// This is used for loading all the resources of the game the use has chosen.
// It loads graphics, sound and text into the memory
///
bool VorticonEngine::loadResources( const Uint8 flags )
{
    gLogging.ftextOut("Loading Vorticon Engine...<br>");

    mEngineLoader.setStyle(PROGRESS_STYLE_BAR);


    struct VorticonDataLoad : public Action
    {
        const int mEp;
        const Uint8 mFlags;
        const std::string &mDataPath;
        CResourceLoaderBackground &mLoader;

        VorticonDataLoad(const int ep,
                         const Uint8 flags,
                         const std::string &datapath,
                         CResourceLoaderBackground &loader) :
            mEp(ep),
            mFlags(flags),
            mDataPath(datapath),
            mLoader(loader) {}

        int handle()
        {
            CExeFile &ExeFile = gKeenFiles.exeFile;
            int version = ExeFile.getEXEVersion();
            unsigned char *p_exedata = ExeFile.getRawData();
            const auto pexedatasize = ExeFile.getRawDataSize();
/*
            if( mEp == 1 && version == 134)
            {
                gLogging.ftextOut("This version of the game is not supported!<br>");
                return 0;
            }
*/
            // Patch the EXE-File-Data directly in the memory.
            CPatcher Patcher(ExeFile, gBehaviorEngine.mPatchFname);
            Patcher.process();

            mLoader.setPermilage(100);

            gTimer.setLPS(DEFAULT_LPS_VORTICON);

            gBehaviorEngine.readTeleporterTable(p_exedata);

            if( (mFlags & LOADGFX) == LOADGFX )
            {
                // Decode the entire graphics for the game (EGALATCH, EGASPRIT, etc.)
                // This will also read the Tile-Properties
                CEGAGraphicsVort graphics(mLoader);
                graphics.loadData(version, p_exedata);
                mLoader.setPermilage(400);
                mLoader.setStyle(PROGRESS_STYLE_BITMAP);
            }

            if( (mFlags & LOADSTR) == LOADSTR )
            {
                // load the strings.
                CMessages Messages(p_exedata, pexedatasize, mEp, false, version);
                Messages.extractGlobalStringsUsingExe();
                mLoader.setPermilage(500);
            }

            if( (mFlags & LOADSND) == LOADSND )
            {
                // Load the sound data
                setupAudio();
                gAudio.setLoadAudioResourcesFcn(setupAudio);
                mLoader.setPermilage(800);
            }

            gBehaviorEngine.getPhysicsSettings().loadGameConstants(mEp, p_exedata);
            mLoader.setPermilage(900);

            // If there are patches left that must be apllied later, do it here!
            Patcher.postProcess();

            mLoader.setPermilage(1000);

            gEventManager.add(new FinishedLoadingResources());
            return 1;
        }
    };

    mEngineLoader.RunLoadActionBackground(new VorticonDataLoad(mEp, flags, mDataPath, mEngineLoader));
    mEngineLoader.start();

    return true;
}

void VorticonEngine::switchToPassiveMode()
{
    // Now look if there are any old savegames that need to be converted
    gSaveGameController.setGameDirectory(mDataPath);
    gSaveGameController.setEpisode(mEp);
    WebBridge::loadWorldMapSnapshot(mEp, mDataPath);

    mpScene.reset( new vorticon::CPassiveVort() );

    if(!setupNativeRes("Vorticon", 2))
        gLogging << "Error loading video settings for Vorticon engine while trying to switch passive." << CLogFile::endl;

    //mpGameMode->init();

    mOpenedGamePlay = false;
    gMusicPlayer.stop();

    std::string finaleStr = gArgs.getValue("finale");
    std::transform(finaleStr.begin(), finaleStr.end(), finaleStr.begin(), ::tolower);
    if(finaleStr == "on")
    {
        gEventManager.add( new StartNewGameEvent(EASY) );
    }

    const auto argLevel = gArgs.getValue("level");
    // Level as parameter given?
    if(!argLevel.empty())
    {
        const int startLevel = atoi(argLevel.c_str());
        gEventManager.add(new StartNewGameEvent(EASY, startLevel));
    }

}


void VorticonEngine::pumpEvent(const std::shared_ptr<CEvent> &evPtr)
{
    KeenEngine::pumpEvent(evPtr);

    if( std::dynamic_pointer_cast<const SetNativeResolutionEv>(evPtr) )
    {
        const auto &vidConfig = gVideoDriver.getVidConfig();
        const GsRect<Uint16> gameRect = vidConfig.mGameRect;

        gVideoDriver.setNativeResolution(gameRect, 2);

        if( auto *playgame = dynamic_cast<CPlayGameVorticon*>(mpScene.get()))
        {
            playgame->redrawMap();
        }
        else if( auto *passive = dynamic_cast<vorticon::CPassiveVort*>(mpScene.get()))
        {
            passive->redrawMap();
        }
    }
    else if( std::dynamic_pointer_cast<const FinishedLoadingResources>(evPtr) )
    {
        switchToPassiveMode();
        //gSaveGameController.convertAllOldFormats();
    }
    else if( const auto pNewGame = std::dynamic_pointer_cast<const NewGamePlayersEvent>(evPtr) )
    {
        if(WebBridge::isCompetitiveRaceLocked())
            return;
        gBehaviorEngine.setNumPlayers(pNewGame->mSelection);
        gEventManager.add( new OpenMenuEvent(new CDifficultySelection(Style::VORTICON)) );
        return;
    }
    // Control Menu Events
    else if( const auto ctrlMenu =
             std::dynamic_pointer_cast<const OpenControlMenuEvent>(evPtr) )
    {
        const int players = ctrlMenu->mSelection;
        gEventManager.add( new OpenMenuEvent(
                                new CControlsettings(players,
                                                     Style::VORTICON) ) );
    }
    else if( const auto pPlayGame = std::dynamic_pointer_cast<const GMSwitchToPlayGameMode>(evPtr) )
    {
        const GMSwitchToPlayGameMode &playGame = *pPlayGame;
        const bool fromBridge = g_bridge_initiated_playgame;
        g_bridge_initiated_playgame = false;

        mpScene.reset( new CPlayGameVorticon(playGame.m_startlevel) );

        if(!gEventManager.empty())
            gEventManager.clear();

        if(!setupNativeRes("Vorticon", 2))
            gLogging << "Error loading video settings for Vorticon engine while opening gameplay." << CLogFile::endl;

        //mpGameMode->init();
        mOpenedGamePlay = true;
        gBehaviorEngine.setPause(false);
        gEventManager.add( new CloseAllMenusEvent() );

        if(!fromBridge)
        {
            const int mappedLevel =
                (playGame.m_startlevel >= 1 && playGame.m_startlevel <= 16) ? playGame.m_startlevel : 0;
            WebBridge::notifyLevelStartFromGame(mappedLevel);
        }
    }
    else if( std::dynamic_pointer_cast<const GMSwitchToPassiveMode>(evPtr) )
    {
        mpScene.reset( new vorticon::CPassiveVort() );
        mOpenedGamePlay = false;
        gBehaviorEngine.setPause(false);
        WebBridge::clearGameplayState();

        if(!setupNativeRes("Vorticon", 2))
            gLogging << "Error loading video settings for Vorticon engine while going passive." << CLogFile::endl;

        //mpGameMode->init();
    }
    else if( std::dynamic_pointer_cast<const LoadGameEvent>(evPtr) )
    {
        std::unique_ptr<CPlayGameVorticon> pgVort(new CPlayGameVorticon());
        pgVort->init();
        const bool ok = pgVort->loadXMLGameState();
        if(ok)
        {
            mpScene = std::move(pgVort);
            mOpenedGamePlay = true;
            gBehaviorEngine.setPause(false);
            gEventManager.add( new CloseAllMenusEvent() );
        }
        WebBridge::notifySaveLoadEvent(true, ok);
    }
    else if( std::dynamic_pointer_cast<const OpenMainMenuEvent>(evPtr) )
    {
#if defined (SINGLEPLAYER)
        const bool singlePlayer = true;
#else
        const bool singlePlayer = false;
#endif


        gEventManager.add( new OpenMenuEvent( new MainMenu(mOpenedGamePlay,
                                                           Style::VORTICON,
                                                           singlePlayer, "Vorticon") ) );
    }
    else if( const auto scene =
             std::dynamic_pointer_cast<const StartInfoSceneEvent>(evPtr) )
    {
        gMenuController.lock(true);
        gMenuController.hide(true);
        mpInfoScene = scene->mpScene;
        mpInfoScene->init();
    }
    else if( const auto scene =
             std::dynamic_pointer_cast<const StartHelpEv>(evPtr) )
    {
        gMenuController.lock(true);
        gMenuController.hide(true);

        if(scene->mType ==
           StartHelpEv::Variant::THEGAME)
        {
            mpInfoScene.reset(new CHelp("Game"));
        }
        else if(scene->mType ==
           StartHelpEv::Variant::STORY)
        {
            mpInfoScene.reset(new CStory);
        }
        else if(scene->mType ==
           StartHelpEv::Variant::ORDERING)
        {
            mpInfoScene.reset(new COrderingInfo);
        }
        else if(scene->mType ==
           StartHelpEv::Variant::ABOUT_ID)
        {
            mpInfoScene.reset(new CAbout("ID"));
        }
        else if(scene->mType ==
                StartHelpEv::Variant::ABOUT_CG)
        {
            mpInfoScene.reset(new CAbout("CG"));
        }
        else if(scene->mType ==
                StartHelpEv::Variant::CREDITS)
        {
            mpInfoScene.reset(new CCredits());
        }
        else if(scene->mType ==
                StartHelpEv::Variant::PREVIEWS)
        {
            mpInfoScene.reset(new CPreviews());
        }


        mpInfoScene->init();
    }

}

}
