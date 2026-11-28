#include "QuitMenu.h"

#include <base/CInput.h>
#include <base/GsApp.h>
#include <base/GsEventContainer.h>

#include "engine/core/mode/Scene.h"
#include "engine/core/CBehaviorEngine.h"
#include "engine/CGameLauncher.h"
#include "web_bridge/CGhostPlayer.h"




QuitMenu::QuitMenu(const bool openedGamePlay,
                   const Style style) :
GameMenu( GsRect<float>(0.25f, 0.23f, 0.5f, 0.5f), style, false )
{
    const bool competitiveLocked = WebBridge::isCompetitiveRaceLocked();

    auto endGameBtn =
         mpMenuDialog->add(
                new GameButton( "End Game",
                                new EventEndGamePlay(),
                                style ) );

    if(!openedGamePlay || competitiveLocked)
    {
        endGameBtn->enable(false);
    }

    auto backToLauncher = []()
    {
        gBehaviorEngine.setPause(false);
        gMenuController.clearMenuStack();
        gEventManager.add( new GMSwitchToGameLauncher() );
    };

    auto backToLauncherBtn = mpMenuDialog->add(
           new GameButton( "Back to Game Launcher",
                           backToLauncher,
                           style ) );
    if(competitiveLocked)
    {
        backToLauncherBtn->enable(false);
    }

    auto quitCgBtn = mpMenuDialog->add(new GameButton( "Quit CG", new GMQuit(), style ) );
    if(competitiveLocked)
    {
        quitCgBtn->enable(false);
    }

    setMenuLabel("MAINMENULABEL");

    mpMenuDialog->fit();
    select(0);
}


void QuitMenu::ponder(const float dt)
{
    // If IC_BACK is invoked, make the menu controller close the controller
    if( gInput.getPressedCommand(IC_BACK) )
    {
        gEventManager.add( new CloseMenuEvent(false) );
        return;
    }

    handleInput(dt);

    mpMenuDialog->processLogic();
}
