import { useEffect, useState } from "react";
import type { Bookmark } from "../types.ts";
import type { Store } from "../storage.ts";

const KEY = "bookmarks";

function readBookmarks(store: Store): Bookmark[] {
  const raw = store.read<Partial<Bookmark>[]>(KEY, []);
  return (Array.isArray(raw) ? raw : [])
    .filter((entry) => typeof entry.url === "string")
    .map((entry) => ({ title: entry.title ?? entry.url!, url: entry.url!, description: entry.description ?? "" }));
}

export function useBookmarks(store: Store) {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => readBookmarks(store));

  useEffect(() => {
    store.write(KEY, bookmarks);
  }, [bookmarks, store]);

  function isBookmarked(url: string) {
    return bookmarks.some((bookmark) => bookmark.url === url);
  }

  function toggleBookmark(result: Bookmark) {
    setBookmarks((current) =>
      current.some((entry) => entry.url === result.url)
        ? current.filter((entry) => entry.url !== result.url)
        : [...current, result],
    );
  }

  return { bookmarks, isBookmarked, toggleBookmark };
}
