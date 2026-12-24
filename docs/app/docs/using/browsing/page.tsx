import { Code, H2, P, Page, Section, Table, Ul } from '../../components/content';

export default function BrowsingPage() {
    return (
        <Page
            href="/docs/using/browsing"
            title="everyday browsing"
            description="tabs, bookmarks, history, downloads and the keyboard"
            toc={[
                { id: 'tabs', label: 'tabs' },
                { id: 'bookmarks', label: 'bookmarks' },
                { id: 'history', label: 'history' },
                { id: 'downloads', label: 'downloads' },
                { id: 'errors', label: 'when a page doesn’t load' },
                { id: 'keyboard', label: 'keyboard' },
            ]}
        >
            <Section>
                <H2 id="tabs">tabs</H2>
                <Ul items={[
                    'every tab is a real chromium page that stays alive in the background, so switching tabs never reloads',
                    'back, forward, reload (stop while loading), site icons, titles and a loading spinner',
                    'middle-click closes a tab; tabs shrink before the tab bar scrolls',
                    'links that open a new window open a new tab instead; mailto and tel links go to your system apps',
                    'tabs are restored when you open the app again (never in private mode or for private tabs)',
                ]} />
            </Section>
            <Section>
                <H2 id="bookmarks">bookmarks</H2>
                <P>the star next to the address bar bookmarks the page you’re on. <Code>fjord://bookmarks</Code> lists them with folders, rename and remove, and imports or exports the bookmarks.html format every browser uses.</P>
            </Section>
            <Section>
                <H2 id="history">history</H2>
                <P><Code>fjord://history</Code> shows your past searches and the pages you visited, each environment on its own. remove single pages or delete everything.</P>
            </Section>
            <Section>
                <H2 id="downloads">downloads</H2>
                <P>downloads go straight to your downloads folder through chromium (a name that’s taken gets a number). a downloads button appears in the toolbar, and <Code>fjord://downloads</Code> shows progress, cancel, open and show in folder.</P>
            </Section>
            <Section>
                <H2 id="errors">when a page doesn’t load</H2>
                <P>you get a clear error screen (no connection, site not found, connection refused, untrusted certificate, …) with try again, and the real address stays in the address bar. if a page crashes, a crash screen offers reload.</P>
            </Section>
            <Section>
                <H2 id="keyboard">keyboard</H2>
                <Table head={['keys', 'what it does']} rows={[
                    ['ctrl / cmd + t', 'new tab'],
                    ['ctrl / cmd + shift + t', 'reopen closed tab'],
                    ['ctrl / cmd + w', 'close tab'],
                    ['ctrl / cmd + l', 'address bar'],
                    ['ctrl / cmd + r, f5', 'reload'],
                    ['alt + left / right', 'back and forward'],
                    ['ctrl + tab, ctrl + shift + tab', 'next and previous tab'],
                    ['ctrl + 1 to 9', 'jump to a tab (9 is the last one)'],
                ]} />
                <P>they also work while a website has focus.</P>
            </Section>
        </Page>
    );
}
