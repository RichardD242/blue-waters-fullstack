import { Callout, Code, H2, P, Page, Section, Ul } from '../../components/content';

export default function TripPacksPage() {
    return (
        <Page
            href="/docs/using/trip-packs"
            title="trip packs"
            description="everything for one journey in one place, ready without internet"
            toc={[
                { id: 'what-a-pack-is', label: 'what a pack is' },
                { id: 'readiness', label: 'readiness' },
                { id: 'sharing', label: 'sharing a pack' },
                { id: 'sample', label: 'the sample pack' },
            ]}
        >
            <Section>
                <H2 id="what-a-pack-is">what a pack is</H2>
                <P>a trip pack (<Code>fjord://packs</Code>) collects the resources for one journey: maps and routes, documents, web pages, notes and images, plus a checklist and your notes. add things from the library, add files from your computer, or save the page you’re on straight into a pack.</P>
                <Callout>packs point to library items instead of copying them. removing something from a pack keeps the file; deleting a file from the library takes it out of every pack.</Callout>
                <P>packs can be renamed, duplicated and deleted, searched inside, and given a library image as their cover (or the environment’s own colour). in offroad mode they’re listed on the home page.</P>
            </Section>
            <Section>
                <H2 id="readiness">readiness</H2>
                <P>a pack’s status comes from the files really on disk: ready offline, or for example 2 of 3 available offline.</P>
            </Section>
            <Section>
                <H2 id="sharing">sharing a pack</H2>
                <P>share as a file saves the pack as one <Code>.fjordpack</Code> file: a versioned manifest with the resources inside, compressed. open a pack file adds it as a new pack with its own copies. no upload, no account.</P>
                <Ul items={[
                    'the format and version are checked; files that aren’t packs are refused',
                    'size limits: 300 mb per pack file, 500 mb per resource',
                    'only supported file types are imported, and names or paths from inside the file are never used',
                ]} />
            </Section>
            <Section>
                <H2 id="sample">the sample pack</H2>
                <P>an optional sample pack shows how a pack looks. it contains a made-up route, a short note and a checklist, and is clearly labelled as a sample. delete it whenever you like.</P>
            </Section>
        </Page>
    );
}
