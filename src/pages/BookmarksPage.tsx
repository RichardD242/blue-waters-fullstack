import { useState } from "react";
import BookmarksView from "../browser/views/BookmarksView.tsx";
import { useBookmarks } from "../browser/hooks/useBookmarks.ts";
import { useMode } from "../fjordranger/hooks/useMode.ts";
import { go, useTitle } from "./usePage.ts";

// fjord://bookmarks
export default function BookmarksPage() {
  const { bookmarks, toggleBookmark } = useBookmarks();
  const { mode } = useMode();
  const [notice, setNotice] = useState("");
  useTitle("bookmarks");
  const bridge = window.electron?.bookmarks;

  return (
    <BookmarksView
      bookmarks={bookmarks}
      canEdit={mode !== "military"}
      onOpen={go}
      onRemove={toggleBookmark}
      onUpdate={(url, patch) => bridge?.update?.(url, patch)}
      onImport={async () => {
        const result = await bridge?.importFile?.();
        if (result) setNotice(result.error ?? (result.added === 1 ? "1 bookmark added" : `${result.added} bookmarks added`));
      }}
      onExport={async () => {
        if (await bridge?.exportFile?.()) setNotice("bookmarks exported");
      }}
      notice={notice}
    />
  );
}
