import { Callout, Code, H2, P, Page, Section, Table } from '../../components/content';

export default function SettingsPage() {
    return (
        <Page
            href="/docs/using/settings"
            title="settings"
            description="what you can change, all in one window"
            toc={[
                { id: 'sections', label: 'sections' },
                { id: 'passcode', label: 'passcode lock' },
            ]}
        >
            <Section>
                <H2 id="sections">sections</H2>
                <P>open settings from the gear on the home page, from the toolbar menu, or at <Code>fjord://settings</Code>.</P>
                <Table head={['section', 'what’s in it']} rows={[
                    ['appearance', 'dark mode (modes always use their own dark palette)'],
                    ['search', 'search engine: google, brave search, duckduckgo or a custom https address'],
                    ['security', 'set, lock now and remove the passcode'],
                    ['profile', 'change environment, forget my name'],
                    ['data', 'clear all data: every environment, mode, the library, packs and the search index'],
                    ['mode', 'standard, private or offroad'],
                ]} />
            </Section>
            <Section>
                <H2 id="passcode">passcode lock</H2>
                <P>with a passcode, fjord ranger locks 30 minutes after you unlock it, or right away with lock now. while it’s locked, no website is visible.</P>
                <Callout>the passcode locks the interface. it doesn’t encrypt your files.</Callout>
            </Section>
        </Page>
    );
}
