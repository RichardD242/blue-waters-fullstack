import { Callout, H2, H3, P, Page, Section, Table, Ul } from '../../components/content';

export default function ModesPage() {
    return (
        <Page
            href="/docs/using/modes"
            title="modes"
            description="a mode changes how the browser behaves, in either environment"
            toc={[
                { id: 'overview', label: 'overview' },
                { id: 'private', label: 'private mode' },
                { id: 'offroad', label: 'offroad mode' },
            ]}
        >
            <Section>
                <H2 id="overview">overview</H2>
                <Table head={['mode', 'what it does']} rows={[
                    ['standard', 'a regular browser in your environment’s design'],
                    ['private', 'nothing kept on this computer after you leave'],
                    ['offroad', 'offline work: save pages, documents, routes and maps and use them without internet'],
                ]} />
                <P>while a mode is on, the browser uses the mode’s own look (always dark, no logo, just its name). pick a mode from the toolbar menu or in settings.</P>
            </Section>
            <Section>
                <H2 id="private">private mode</H2>
                <Ul items={[
                    'no history, no saved tabs, no bookmarks',
                    'websites run in a separate in-memory session; its cookies, cache and site data are wiped when you leave private mode or close the app',
                    'every site gets do not track and global privacy control, and all permission requests (camera, microphone, location, notifications) are denied',
                ]} />
                <Callout>private mode keeps your activity off this computer. websites, your network and your search engine can still see what you do online, and downloads are saved like normal files.</Callout>
                <H3>private tabs</H3>
                <P>outside private mode you can still open a single private tab (the eye button in the toolbar). it doesn’t add history or suggestions and has its own in-memory session.</P>
            </Section>
            <Section>
                <H2 id="offroad">offroad mode</H2>
                <Ul items={[
                    'typing a search looks on this device first; pick web on the results page to search online',
                    'a save button next to the address bar keeps the page you’re on, or puts it straight into a trip pack',
                    'your trip packs are listed on the home page',
                    'it keeps its own tabs, history and bookmarks',
                ]} />
            </Section>
        </Page>
    );
}
