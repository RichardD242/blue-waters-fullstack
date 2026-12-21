import { useEffect, useState } from "react";
import { useAppState } from "../fjordranger/appState.ts";
import { themeFor } from "../fjordranger/themes.ts";

/** is this page in a private tab? */
export function usePageInfo() {
  const [info, setInfo] = useState({ private: false, military: false });
  useEffect(() => {
    window.electron?.page?.info().then(setInfo);
  }, []);
  return info;
}

export function usePageTheme() {
  return themeFor(useAppState());
}

/** go somewhere in this tab (real navigation, so back/forward work) */
export function go(url: string) {
  if (url.startsWith("file:")) {
    // saved offline pages: only the main process may open local files
    window.electron?.page?.navigate(url);
    return;
  }
  window.location.assign(url);
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
