import { Callout, Code, H2, P, Page, Section, Ul } from '../../components/content';

export default function OfflineLibraryPage() {
    return (
        <Page
            href="/docs/using/offline-library"
            title="offline library"
            description="everything you deliberately saved to this computer, readable without internet"
            toc={[
                { id: 'what-you-can-keep', label: 'what you can keep' },
                { id: 'saving-pages', label: 'saving pages' },
                { id: 'organising', label: 'finding and organising' },
                { id: 'limits', label: 'what works offline' },
            ]}
        >
            <Section>
                <H2 id="what-you-can-keep">what you can keep</H2>
                <P>the library lives at <Code>fjord://offline</Code> (or offline library in the menu). it holds:</P>
                <Ul items={[
                    'saved web pages (a chromium mhtml snapshot plus the page’s readable text)',
                    'pdfs, saved from the web as real files or added from your computer',
                    'text and markdown files, html files and images',
                    'gpx routes and mbtiles maps (see routes and maps)',
                    'notes you write in fjord ranger',
                ]} />
            </Section>
            <Section>
                <H2 id="saving-pages">saving pages</H2>
                <P>in offroad mode, press the save button next to the address bar. with trip packs you can choose to save into one directly. saving the same address again replaces the older copy. when you open a saved copy, a bar above the page says it’s an offline copy, when it was saved and where it came from.</P>
            </Section>
            <Section>
                <H2 id="organising">finding and organising</H2>
                <Ul items={[
                    'search finds words inside saved pages and documents, not just titles',
                    'filter by type and sort by newest, name or size',
                    'rename and tag items, delete them (with a confirm step)',
                    'update copy saves a page or pdf again from its original address when you’re online',
                    'each item shows its type, source, size and date, and says file missing if the file is gone',
                ]} />
            </Section>
            <Section>
                <H2 id="limits">what works offline</H2>
                <Callout>saved pages are snapshots. videos, live content and anything behind a login may not work offline. text inside pdfs isn’t searchable yet; pdfs are found by their title and source.</Callout>
            </Section>
        </Page>
    );
}
