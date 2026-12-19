import type { UIRoute } from './core/UIRoute';
import { MatchResultPopup } from './popups/MatchResultPopup';
import type { MatchResultChoice, MatchResultData } from './popups/MatchResultPopup';

// Every view the game can open. To add one, put its prefab under assets/resources/ui and declare its route here.

const matchSurvived: UIRoute<MatchResultData | undefined, MatchResultChoice> = {
    prefabPath: 'ui/SurvivedPopup', layer: 'popup', view: MatchResultPopup,
};

const matchDefeated: UIRoute<MatchResultData | undefined, MatchResultChoice> = {
    prefabPath: 'ui/GameOverPopup', layer: 'popup', view: MatchResultPopup,
};

export const UIRoutes = { matchSurvived, matchDefeated } as const;
