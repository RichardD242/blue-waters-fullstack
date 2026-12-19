import { useEffect, useState } from "react";
import type { Bookmark } from "../types.ts";

const STORAGE_KEY = "bluewaters:bookmarks";

function readBookmarks(): Bookmark[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return [];
  }
  try {
    return JSON.parse(raw) as Bookmark[];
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

  function toggleBookmark(bookmark: Bookmark) {
    setBookmarks((current) =>
      current.some((entry) => entry.url === bookmark.url)
        ? current.filter((entry) => entry.url !== bookmark.url)
        : [...current, { title: bookmark.title, url: bookmark.url }],
    );
  }

  return { bookmarks, isBookmarked, toggleBookmark };
}
