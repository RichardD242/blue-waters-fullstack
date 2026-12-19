import { useEffect, useState } from "react";
import type { SearchResult, Tab, TabMode } from "../types.ts";
import { queryFromSearchUrl } from "../utils/url.ts";

const TABS_KEY = "bluewaters:tabs";
const ACTIVE_KEY = "bluewaters:active-tab";

function createTab(mode: TabMode = "home", isPrivate = false): Tab {
  return {
    id: crypto.randomUUID(),
    mode,
    title: "new tab",
    query: "",
    url: "",
    results: null,
    elapsedMs: 0,
    private: isPrivate,
  };
}

const MODES: TabMode[] = ["home", "search", "history", "site"];

// saved tabs may come from older versions of the app
type StoredTab = Omit<Partial<Tab>, "mode"> & { mode?: string; results?: SearchResult[] | null };

function normalizeTab(raw: StoredTab): Tab {
  const fresh = createTab();
  const tab: Tab = {
    id: raw.id ?? fresh.id,
    mode: MODES.includes(raw.mode as TabMode) ? (raw.mode as TabMode) : "home",
    title: raw.title ?? fresh.title,
    query: raw.query ?? "",
    url: raw.url ?? "",
    results: raw.results ?? null,
    elapsedMs: raw.elapsedMs ?? 0,
    private: raw.private ?? false,
  };
  // a search engine page opened as a site (previous version) becomes a normal search again
  const query = tab.mode === "site" ? queryFromSearchUrl(tab.url) : null;
  if (query) {
    return { ...tab, mode: "search", query, url: "", title: query, results: null, elapsedMs: 0 };
  }
  if (tab.mode === "home") {
    return { ...tab, title: "new tab" };
  }
  return tab;
}

function readTabs(): Tab[] {
  const raw = localStorage.getItem(TABS_KEY);
  if (!raw) {
    return [createTab()];
  }
  try {
    const parsed = (JSON.parse(raw) as StoredTab[]).map(normalizeTab);
    return parsed.length > 0 ? parsed : [createTab()];
  } catch {
    return [createTab()];
  }
}

function readActiveId(tabs: Tab[]): string {
  const raw = localStorage.getItem(ACTIVE_KEY);
  return raw && tabs.some((tab) => tab.id === raw) ? raw : tabs[0].id;
}

export function useTabs() {
  const [tabs, setTabs] = useState<Tab[]>(() => readTabs());
  const [activeId, setActiveId] = useState<string>(() => readActiveId(tabs));

  useEffect(() => {
    const persisted = tabs.filter((tab) => !tab.private);
    localStorage.setItem(TABS_KEY, JSON.stringify(persisted));
  }, [tabs]);

  useEffect(() => {
    localStorage.setItem(ACTIVE_KEY, activeId);
  }, [activeId]);

  function openTab(mode: TabMode = "home", isPrivate = false) {
    const tab = createTab(mode, isPrivate);
    setTabs((current) => [...current, tab]);
    setActiveId(tab.id);
    return tab.id;
  }

  function closeTab(id: string) {
    setTabs((current) => {
      const next = current.filter((tab) => tab.id !== id);
      if (next.length === 0) {
        const fallback = createTab();
        setActiveId(fallback.id);
        return [fallback];
      }
      if (id === activeId) {
        setActiveId(next[next.length - 1].id);
      }
      return next;
    });
  }

  function updateTab(id: string, patch: Partial<Tab>) {
    setTabs((current) => current.map((tab) => (tab.id === id ? { ...tab, ...patch } : tab)));
  }

  const activeTab = tabs.find((tab) => tab.id === activeId) ?? tabs[0];

  return { tabs, activeTab, openTab, closeTab, setActiveId, updateTab };
}
