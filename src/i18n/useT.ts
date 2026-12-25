import { useSyncExternalStore } from "react";
import { getTranslate, subscribeToLanguage, type Translate } from "./index";

/**
 * Translate function for components: `const t = useT()`. The component redraws when the language
 * changes, and `t` is a new function then, so list it as a dependency in useMemo and useEffect.
 */
export function useT(): Translate {
  return useSyncExternalStore(subscribeToLanguage, getTranslate, getTranslate);
}
