import { useEffect, useState } from "react";
import type { Bookmark } from "../types.ts";

const STORAGE_KEY = "bluewaters:bookmarks";

function readBookmarks(): Bookmark[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return [];
  }
  try {
    return (JSON.parse(raw) as Partial<Bookmark>[])
      .filter((entry) => typeof entry.url === "string")
      .map((entry) => ({ title: entry.title ?? entry.url!, url: entry.url!, description: entry.description ?? "" }));
  } catch {
    return [];
  }
}

export function useBookmarks() {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => readBookmarks());

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bookmarks));
  }, [bookmarks]);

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
