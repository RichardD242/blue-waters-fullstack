import BookmarksPanel from "../components/BookmarksPanel.tsx";
import type { Bookmark } from "../types.ts";

interface SavedViewProps {
  bookmarks: Bookmark[];
  onOpen: (url: string) => void;
  onRemove: (bookmark: Bookmark) => void;
}

export default function SavedView({ bookmarks, onOpen, onRemove }: SavedViewProps) {
  return (
    <main className="flex flex-1 flex-col items-center gap-6 bg-white px-4 py-16 dark:bg-slate-900">
      <p className="text-lg text-slate-500 dark:text-slate-400">saved {bookmarks.length > 0 && `(${bookmarks.length})`}</p>
      <BookmarksPanel bookmarks={bookmarks} onOpen={onOpen} onRemove={onRemove} />
    </main>
  );
}
