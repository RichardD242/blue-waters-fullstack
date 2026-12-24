import { Callout, Code, H2, P, Page, Section, Ul } from '../../components/content';

export default function PrivacyPage() {
    return (
        <Page
            href="/docs/inside/privacy"
            title="privacy and data"
            description="what fjord ranger keeps, where, and what it doesn’t promise"
            toc={[
                { id: 'principles', label: 'principles' },
                { id: 'on-disk', label: 'what’s on disk' },
                { id: 'honest', label: 'what it doesn’t promise' },
            ]}
        >
            <Section>
                <H2 id="principles">principles</H2>
                <Ul items={[
                    'no accounts and no telemetry',
                    'everything fjord ranger keeps stays on your computer',
                    'online search talks to the search engine you picked, like in any browser',
                    'suggestions never go online',
                ]} />
            </Section>
            <Section>
                <H2 id="on-disk">what’s on disk</H2>
                <P>all of it lives in the app’s user data folder:</P>
                <Ul items={[
                    <><Code>app.json</Code>: name, environment, mode, dark mode, the passcode’s hash</>,
                    <>per environment: <Code>tabs.json</Code>, <Code>history.json</Code>, <Code>visits.json</Code>, <Code>bookmarks.json</Code></>,
                    <><Code>library/</Code> and <Code>packs.json</Code>: the offline library and trip packs</>,
                    <><Code>fjord-index.sqlite</Code>: the local search index (rebuilt from the data above)</>,
                    <><Code>search-settings.json</Code>: your search engine</>,
                ]} />
                <P>settings, data, clear all data removes all of it.</P>
            </Section>
            <Section>
                <H2 id="honest">what it doesn’t promise</H2>
                <Callout>fjord ranger doesn’t make you anonymous. private mode keeps your activity off this computer, but websites, your network and your search engine can still see what you do online. the passcode locks the interface and doesn’t encrypt your files.</Callout>
            </Section>
        </Page>
    );
}
