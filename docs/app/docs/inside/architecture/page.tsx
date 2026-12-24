import { Code, H2, P, Page, Pre, Section, Ul } from '../../components/content';

export default function ArchitecturePage() {
    return (
        <Page
            href="/docs/inside/architecture"
            title="architecture"
            description="how fjord ranger is built: the way chromium-based browsers are"
            toc={[
                { id: 'processes', label: 'main process and window' },
                { id: 'fjord-pages', label: 'fjord:// pages' },
                { id: 'security', label: 'security boundaries' },
                { id: 'data', label: 'data and search' },
                { id: 'structure', label: 'project structure' },
            ]}
        >
            <Section>
                <H2 id="processes">main process and window</H2>
                <Ul items={[
                    <>the main process owns the tabs (<Code>electron/tabs.cjs</Code>): every tab is a <Code>WebContentsView</Code>, only the active one is attached to the window</>,
                    'the window only draws the browser chrome (tab bar, toolbar) and the full-window screens (lock, welcome, name, environment picker). while one of those shows, no page is visible',
                    'dropdowns and the browser menu are drawn in a small transparent overlay page above the website',
                ]} />
            </Section>
            <Section>
                <H2 id="fjord-pages">fjord:// pages</H2>
                <P>fjord ranger’s own pages are real pages at <Code>fjord://</Code> addresses, served by <Code>electron/protocol.cjs</Code> from the same react bundle: home, search, history, bookmarks, downloads, offline, packs and settings. they have real back and forward history. websites can’t open them.</P>
            </Section>
            <Section>
                <H2 id="security">security boundaries</H2>
                <Ul items={[
                    <>two preloads: <Code>preload-ui.cjs</Code> for the window, <Code>preload-fjord.cjs</Code> for fjord pages (it exposes nothing on websites)</>,
                    'websites run sandboxed with context isolation and no node access',
                    'every ipc channel checks who is asking (the window, a fjord page, or the overlay) and refuses anything else',
                    'local files open only through the library; map tiles and pack covers only load into fjord pages',
                ]} />
            </Section>
            <Section>
                <H2 id="data">data and search</H2>
                <Ul items={[
                    <><Code>store.cjs</Code>: app state, history, visited pages and bookmarks per environment (military mode, now called private, in memory only)</>,
                    <><Code>library.cjs</Code> and <Code>packs.cjs</Code>: the offline library and trip packs</>,
                    <><Code>localindex.cjs</Code>: the local full-text index (sqlite fts5)</>,
                    <><Code>search/</Code>: <Code>providers.cjs</Code> (search engines) and <Code>hybrid.cjs</Code> (one dispatch for every search box, suggestions)</>,
                    <><Code>downloads.cjs</Code>, <Code>bookmarks-io.cjs</Code>, <Code>settings.cjs</Code></>,
                ]} />
            </Section>
            <Section>
                <H2 id="structure">project structure</H2>
                <Pre>{`src/
  main.tsx         the window ui, or the fjord:// page for this address
  fjordranger/     welcome area, environments, modes, app state, themes
  browser/         browser chrome, shared components, views, hooks
  pages/           fjord:// pages
  environments/    blue waters and white highlands themes
  modes/           private and offroad themes
electron/          main process (see above)
docs/              these docs (next.js)
public/            logos, banners, environment photos`}</Pre>
            </Section>
        </Page>
    );
}
