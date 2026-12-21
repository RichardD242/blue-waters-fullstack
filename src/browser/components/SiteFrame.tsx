import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ExternalLink } from "lucide-react";

interface SiteFrameProps {
  url: string;
  /** called when the page navigates by itself (clicking a result, a link, …) */
  onNavigate: (url: string) => void;
  /** website session: undefined = normal, "military" / "private" = in-memory, wiped */
  partition?: string;
  /** the page's webContents id (used to save it for offline reading) */
  onReady?: (webContentsId: number) => void;
}

const isElectron = Boolean(window.electron);

export default function SiteFrame({ url, onNavigate, partition, onReady }: SiteFrameProps) {
  const [slow, setSlow] = useState(false);
  const [initialUrl] = useState(url);
  const webviewRef = useRef<HTMLWebViewElement | null>(null);
  // the url the webview is currently on; lets us tell our own loads from page navigations
  const currentUrlRef = useRef(url);
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  // load a new url only when it comes from us (address bar, search), not from the page itself
  useEffect(() => {
    const node = webviewRef.current as Electron.WebviewTag | null;
    if (!isElectron || !node || url === currentUrlRef.current) return;
    currentUrlRef.current = url;
    node.src = url;
  }, [url]);

  useEffect(() => {
    setSlow(false);
    // saved offline pages (file:) load from disk, the "taking a while" hint makes no sense there
    if (!/^https?:/i.test(url)) return;
    const timer = setTimeout(() => setSlow(true), 3500);
    return () => clearTimeout(timer);
  }, [url]);

  useEffect(() => {
    const node = webviewRef.current as Electron.WebviewTag | null;
    if (!isElectron || !node) {
      return;
    }
    const onStop = () => setSlow(false);
    const onDomReady = () => {
      try {
        onReadyRef.current?.(node.getWebContentsId());
      } catch {
        // not attached yet
      }
    };
    const onNav = (event: Electron.DidNavigateEvent) => {
      currentUrlRef.current = event.url;
      onNavigateRef.current(event.url);
    };
    const onNavInPage = (event: Electron.DidNavigateInPageEvent) => {
      if (!event.isMainFrame) return;
      currentUrlRef.current = event.url;
      onNavigateRef.current(event.url);
    };
    node.addEventListener("did-stop-loading", onStop);
    node.addEventListener("dom-ready", onDomReady);
    node.addEventListener("did-navigate", onNav);
    node.addEventListener("did-navigate-in-page", onNavInPage);
    return () => {
      node.removeEventListener("did-stop-loading", onStop);
      node.removeEventListener("dom-ready", onDomReady);
      node.removeEventListener("did-navigate", onNav);
      node.removeEventListener("did-navigate-in-page", onNavInPage);
    };
  }, []);

  return (
    <div className="relative flex w-full flex-1 flex-col">
      {slow && (
        <div className="flex items-center justify-between gap-4 border-b border-amber-100 bg-amber-50 px-4 py-2 text-sm text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
          <span className="flex items-center gap-2">
            <AlertTriangle size={14} />
            this site is taking a while to load
          </span>
          <a href={url} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-medium hover:underline">
            open in new tab
            <ExternalLink size={12} />
          </a>
        </div>
      )}
      {isElectron ? (
        <webview ref={webviewRef} src={initialUrl} partition={partition} className="w-full flex-1 border-0" allowpopups />
      ) : (
        <iframe
          src={url}
          title={url}
          className="w-full flex-1 border-0"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          onLoad={() => setSlow(false)}
        />
      )}
    </div>
  );
}
