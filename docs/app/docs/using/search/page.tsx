import { Callout, Code, H2, P, Page, Section, Ul } from '../../components/content';

export default function SearchPage() {
    return (
        <Page
            href="/docs/using/search"
            title="search"
            description="fjord hybrid search: one search box, the web or this device"
            toc={[
                { id: 'one-box', label: 'one search box' },
                { id: 'web', label: 'searching the web' },
                { id: 'device', label: 'searching this device' },
                { id: 'suggestions', label: 'suggestions' },
            ]}
        >
            <Section>
                <H2 id="one-box">one search box</H2>
                <P>the address bar, the big field on the home page, the history page and the local results page all search the same way. what you type decides what happens:</P>
                <Ul items={[
                    'a website address opens the website (local addresses like localhost use http, everything else https)',
                    <>a fjord address like <Code>fjord://history</Code> opens that fjord ranger page</>,
                    'anything else searches the web, or this device in offroad mode and when you’re offline',
                ]} />
            </Section>
            <Section>
                <H2 id="web">searching the web</H2>
                <P>web searches open on your search engine’s own website, as a normal page in the tab: google by default, or brave search, duckduckgo, or any https search address with <Code>%s</Code> where the search goes (settings, search).</P>
                <P>fjord ranger doesn’t change those pages, scrape them or use their apis. if a search engine shows an error or a verification check, you see exactly that and decide what to do.</P>
            </Section>
            <Section>
                <H2 id="device">searching this device</H2>
                <P>fjord ranger’s own search lives at <Code>fjord://search?q=…</Code>. it searches everything saved on this computer and works without internet:</P>
                <Ul items={[
                    'saved pages and their text, pdfs and documents, notes, routes, maps and trip packs',
                    'bookmarks, past searches and pages you visited',
                ]} />
                <P>each result says what it is and whether it’s really available offline or only links to the web. pick web at the top of the results to run the same search online.</P>
                <Callout>the local search is a real full-text index (sqlite fts5, built into electron, nothing to install). it’s only an index: it’s rebuilt from your data in the background and never replaces it. private mode and private tabs are never indexed.</Callout>
            </Section>
            <Section>
                <H2 id="suggestions">suggestions</H2>
                <P>while you type, suggestions come only from this computer: open tabs, bookmarks, history, visited pages and saved resources. nothing you type is sent anywhere until you press enter. use the arrow keys to move, enter to pick and escape to close; the list scrolls when it’s longer than the window.</P>
            </Section>
        </Page>
    );
}
