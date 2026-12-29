import { useEffect } from "react";
import { useI18n } from "@core/i18n";
import type { ActiveScreen } from "./SessionHostContext";

const SCREEN_TITLE_KEYS: Record<ActiveScreen, string> = {
  auth: "app.title.auth",
  lobby: "app.title.lobby",
  table: "app.title.table",
  "dev-test": "app.title.devTest",
};

// Sync browser document title with screen
export function useDocumentScreenTitle(screen: ActiveScreen): void {
  const { t } = useI18n();

  useEffect(() => {
    document.title = t(SCREEN_TITLE_KEYS[screen]);
  }, [screen, t]);
}
