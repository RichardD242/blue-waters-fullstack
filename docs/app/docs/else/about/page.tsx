import { Banner, H2, P, Page, Section } from '../../components/content';

export default function AboutPage() {
    return (
        <Page
            href="/docs/else/about"
            title="about"
            description="why fjord ranger exists"
            toc={[
                { id: 'motivation', label: 'motivation' },
                { id: 'the-name', label: 'the name' },
            ]}
        >
            <Section>
                <Banner src="/fjordranger-banner.png" alt="fjord ranger" />
                <H2 id="motivation">motivation</H2>
                <P>blue waters started as my very own search engine. the goal is to make it very personal to me and fix my problems with regular browsers. fjord ranger grew around it: one browser with calm environments, a private mode and an offline workspace for trips.</P>
            </Section>
            <Section>
                <H2 id="the-name">the name</H2>
                <P>fjords and ranges: the coast and the mountains. blue waters is the coastal environment, white highlands the alpine one.</P>
            </Section>
        </Page>
    );
}
