// every docs page, in reading order (the sidebar, search and previous / next links use this)
export const nav = [
    {
        label: 'Start',
        items: [
            { label: 'Home', href: '/docs/home' },
            { label: 'Getting Started', href: '/docs/getting-started' },
        ],
    },
    {
        label: 'Using Fjord Ranger',
        items: [
            { label: 'Environments', href: '/docs/using/environments' },
            { label: 'Modes', href: '/docs/using/modes' },
            { label: 'Search', href: '/docs/using/search' },
            { label: 'Everyday Browsing', href: '/docs/using/browsing' },
            { label: 'Offline Library', href: '/docs/using/offline-library' },
            { label: 'Trip Packs', href: '/docs/using/trip-packs' },
            { label: 'Routes and Maps', href: '/docs/using/routes-and-maps' },
            { label: 'Settings', href: '/docs/using/settings' },
        ],
    },
    {
        label: 'Inside',
        items: [
            { label: 'Architecture', href: '/docs/inside/architecture' },
            { label: 'Privacy and Data', href: '/docs/inside/privacy' },
        ],
    },
    {
        label: 'Else',
        items: [
            { label: 'About', href: '/docs/else/about' },
            { label: 'Docs', href: '/docs/else' },
        ],
    },
]

export const pages = nav.flatMap(group => group.items.map(item => ({ ...item, group: group.label })));

/** the page before and after this one, for the previous / next links */
export function neighbours(href: string) {
    const i = pages.findIndex(p => p.href === href);
    return { prevPage: i > 0 ? pages[i - 1] : undefined, nextPage: i >= 0 && i < pages.length - 1 ? pages[i + 1] : undefined };
}
