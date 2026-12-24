import { Callout, Code, H2, P, Page, Pre, Section, Ul } from '../components/content';

export default function GettingStartedPage() {
    return (
        <Page
            href="/docs/getting-started"
            title="getting started"
            description="everything you need to run fjord ranger, from the source or as an installed app"
            toc={[
                { id: 'overview', label: 'overview' },
                { id: 'requirements', label: 'requirements' },
                { id: 'installation', label: 'installation' },
                { id: 'usage', label: 'usage' },
                { id: 'installer', label: 'building the installer' },
                { id: 'first-start', label: 'first start' },
            ]}
        >
            <Section>
                <H2 id="overview">overview</H2>
                <P>fjord ranger is a desktop browser built with electron, react, typescript and vite. it works right after installing: no account, no api key, no docker and no server to run. everything it keeps stays on your computer.</P>
            </Section>
            <Section>
                <H2 id="requirements">requirements</H2>
                <P>to run it from the source code you need:</P>
                <Ul items={['node.js 20 or later', 'npm', 'git']} />
                <P>the installed app needs nothing else.</P>
            </Section>
            <Section>
                <H2 id="installation">installation</H2>
                <P>clone the repo and install the dependencies:</P>
                <Pre>{`git clone https://github.com/RichardD242/blue-waters-fullstack.git
cd blue-waters-fullstack
npm install`}</Pre>
                <Callout>run these from the project root, not from inside <Code>src</Code> or <Code>electron</Code>. there&apos;s no <Code>.env</Code> to set up.</Callout>
            </Section>
            <Section>
                <H2 id="usage">usage</H2>
                <P>start the app with live reload:</P>
                <Pre>npm run electron:dev</Pre>
                <P>this starts the vite dev server and an electron window pointed at it. fjord ranger&apos;s own <Code>fjord://</Code> pages are forwarded to vite too.</P>
            </Section>
            <Section>
                <H2 id="installer">building the installer</H2>
                <Pre>npm run electron:build</Pre>
                <P>this type-checks, builds and packages the app with electron-builder into <Code>release/</Code>: an nsis installer on windows, a <Code>.dmg</Code> on macos and an appimage on linux. the installers aren&apos;t code-signed yet, so windows and macos warn the first time you open them.</P>
            </Section>
            <Section>
                <H2 id="first-start">first start</H2>
                <Ul items={[
                    'the welcome screen greets you with fjord ranger, click "begin your journey here"',
                    'tell it your name, or skip',
                    'pick your environment, blue waters or white highlands',
                    'browse. switch environment or mode any time from the menu at the right end of the toolbar',
                ]} />
            </Section>
        </Page>
    );
}
