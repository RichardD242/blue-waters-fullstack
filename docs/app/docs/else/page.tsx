import { Code, H2, P, Page, Pre, Section, Ul } from '../components/content';

export default function DocsAboutDocsPage() {
    return (
        <Page
            href="/docs/else"
            title="docs"
            description="how these docs are built and how to change them"
            toc={[
                { id: 'running', label: 'running the docs' },
                { id: 'adding-a-page', label: 'adding a page' },
            ]}
        >
            <Section>
                <H2 id="running">running the docs</H2>
                <P>the docs are a small next.js site in the <Code>docs/</Code> folder, separate from the app:</P>
                <Pre>{`cd docs
npm install
npm run dev`}</Pre>
                <P>then open <Code>http://localhost:3000</Code>.</P>
            </Section>
            <Section>
                <H2 id="adding-a-page">adding a page</H2>
                <Ul items={[
                    <>add a folder with a <Code>page.tsx</Code> under <Code>docs/app/docs/</Code></>,
                    <>add it to <Code>docs/app/docs/components/nav.ts</Code>; the sidebar, search and previous / next links follow from there</>,
                    <>write the page with the <Code>Page</Code>, <Code>H2</Code>, <Code>P</Code>, <Code>Ul</Code>, <Code>Pre</Code> and <Code>Callout</Code> components from <Code>components/content.tsx</Code></>,
                ]} />
            </Section>
        </Page>
    );
}
