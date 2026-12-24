import { Banner, H2, P, Page, Section, Ul } from '../../components/content';

export default function EnvironmentsPage() {
    return (
        <Page
            href="/docs/using/environments"
            title="environments"
            description="your own browsing spaces, each with its own look and its own data"
            toc={[
                { id: 'blue-waters', label: 'blue waters' },
                { id: 'white-highlands', label: 'white highlands' },
                { id: 'what-an-environment-keeps', label: 'what an environment keeps' },
                { id: 'switching', label: 'switching' },
            ]}
        >
            <Section>
                <H2 id="blue-waters">blue waters</H2>
                <Banner src="/bluewaters-banner.png" alt="blue waters" />
                <P>the coastal environment, in blue. the original fjord ranger environment.</P>
            </Section>
            <Section>
                <H2 id="white-highlands">white highlands</H2>
                <Banner src="/whitehighlands-banner.png" alt="white highlands" />
                <P>the alpine environment: the same browser in graphite and charcoal, with its own logo.</P>
            </Section>
            <Section>
                <H2 id="what-an-environment-keeps">what an environment keeps</H2>
                <Ul items={[
                    'its own tabs, restored when you come back',
                    'its own bookmarks and history',
                    'its own website logins and cookies: each environment has its own chromium session, so being logged in somewhere in blue waters does not log you in in white highlands',
                ]} />
                <P>the offline library and trip packs are shared by both environments.</P>
            </Section>
            <Section>
                <H2 id="switching">switching</H2>
                <P>open the menu at the right end of the toolbar and pick the other environment. its tabs come back exactly where you left them; nothing goes through the welcome screens again.</P>
            </Section>
        </Page>
    );
}
