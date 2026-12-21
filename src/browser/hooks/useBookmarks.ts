import { useEffect, useState } from "react";
import type { Bookmark } from "../types.ts";

// bookmarks of the current environment, kept by the main process
export function useBookmarks() {
  const bridge = window.electron?.bookmarks;
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);

  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    const load = () => bridge.get().then((list) => alive && setBookmarks(list));
    load();
    const off = bridge.onChanged((change) => change.kind === "bookmarks" && load());
    return () => {
      alive = false;
      off();
    };
  }, [bridge]);

  function isBookmarked(url: string) {
    return bookmarks.some((bookmark) => bookmark.url === url);
  }

  function toggleBookmark(result: Bookmark) {
    bridge?.toggle(result).then(setBookmarks);
  }

  return { bookmarks, isBookmarked, toggleBookmark };
}
