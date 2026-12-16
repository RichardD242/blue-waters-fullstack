import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ExternalLink } from "lucide-react";

interface SiteFrameProps {
  url: string;
}

const isElectron = Boolean(window.blueWaters);

export default function SiteFrame({ url }: SiteFrameProps) {
  const [slow, setSlow] = useState(false);
  const webviewRef = useRef<HTMLWebViewElement | null>(null);

  useEffect(() => {
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), 3500);
    return () => clearTimeout(timer);
  }, [url]);

  useEffect(() => {
    const node = webviewRef.current as Electron.WebviewTag | null;
    if (!isElectron || !node) {
      return;
    }
    const onStop = () => setSlow(false);
    node.addEventListener("did-stop-loading", onStop);
    return () => {
      node.removeEventListener("did-stop-loading", onStop);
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
        <webview ref={webviewRef} src={url} className="w-full flex-1 border-0" allowpopups />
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
