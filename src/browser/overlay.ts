// Pages are drawn above the window's html, so dropdowns that open from the toolbar (the address bar's
// suggestions, the browser menu) are drawn in one transparent overlay page above everything.
// Only one owner at a time; clicks and hovers go back to whoever opened it.
import type { SuggestionOverlayData } from "../electron.d.ts";

type Owner = "address" | "menu" | "save" | "site";
let owner: Owner | null = null;
const pickHandlers = new Map<Owner, (index: number) => void>();
const hoverHandlers = new Map<Owner, (index: number) => void>();
const dismissHandlers = new Map<Owner, () => void>();

const bridge = () => window.electron?.suggestionsOverlay;

let wired = false;
function wire() {
  if (wired || !bridge()) return;
  wired = true;
  bridge()!.onPicked?.((index) => owner && pickHandlers.get(owner)?.(index));
  bridge()!.onHovered?.((index) => owner && hoverHandlers.get(owner)?.(index));
  // clicking into the page closes whatever is open
  bridge()!.onDismiss?.(() => {
    const current = owner;
    owner = null;
    if (current) dismissHandlers.get(current)?.();
  });
}

export const overlayAvailable = () => Boolean(bridge()?.show);

export function showOverlay(who: Owner, data: SuggestionOverlayData, rect: { x: number; y: number; width: number }) {
  wire();
  if (owner && owner !== who) dismissHandlers.get(owner)?.();
  owner = who;
  bridge()?.show?.(data, rect);
}

export function hideOverlay(who: Owner) {
  if (owner !== who) return;
  owner = null;
  bridge()?.hide?.();
}

export function onOverlay(who: Owner, handlers: { pick: (index: number) => void; hover?: (index: number) => void; dismiss: () => void }) {
  wire();
  pickHandlers.set(who, handlers.pick);
  if (handlers.hover) hoverHandlers.set(who, handlers.hover);
  dismissHandlers.set(who, handlers.dismiss);
  return () => {
    pickHandlers.delete(who);
    hoverHandlers.delete(who);
    dismissHandlers.delete(who);
    hideOverlay(who);
  };
}
