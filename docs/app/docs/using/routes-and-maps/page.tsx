import { Callout, H2, P, Page, Section, Ul } from '../../components/content';

export default function RoutesAndMapsPage() {
    return (
        <Page
            href="/docs/using/routes-and-maps"
            title="routes and maps"
            description="gpx routes and your own offline map files, fully local"
            toc={[
                { id: 'routes', label: 'gpx routes' },
                { id: 'maps', label: 'mbtiles maps' },
                { id: 'licenses', label: 'map data and licenses' },
            ]}
        >
            <Section>
                <H2 id="routes">gpx routes</H2>
                <P>add a gpx file to the library and open it to see its distance, waypoints and line. if an mbtiles map in your library covers the area, the route is drawn on it; if not, you see the route alone and a note that there’s no map for this area.</P>
            </Section>
            <Section>
                <H2 id="maps">mbtiles maps</H2>
                <Ul items={[
                    'raster mbtiles files (png or jpg tiles) open with pan and zoom and show their attribution',
                    'tiles come only from your own file and are only available to fjord ranger’s pages, never to websites',
                    'vector map files aren’t drawn yet',
                ]} />
                <Callout>routes and maps are for planning and reference, not for emergency navigation.</Callout>
            </Section>
            <Section>
                <H2 id="licenses">map data and licenses</H2>
                <P>fjord ranger never downloads map tiles. openstreetmap’s public tile servers don’t allow bulk downloading for offline use, so use maps you made yourself or maps whose license allows offline storage, and keep their attribution.</P>
            </Section>
        </Page>
    );
}
