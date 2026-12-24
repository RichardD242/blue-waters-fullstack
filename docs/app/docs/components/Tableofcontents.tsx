'use client'

import { useEffect, useState } from 'react';

interface TocItem { id: string; label: string; level: number }

export default function TableOfContents({ items }: { items: TocItem[] }) {
    const [active, setActive] = useState('');

    useEffect(() => {
        const observer = new IntersectionObserver(
            entries => {
                const visible = entries.filter(e => e.isIntersecting)
                if (visible.length > 0) setActive(visible[0].target.id)
            },
            { rootMargin: '0px 0px -70% 0px', threshold: 0 }
        );
        items.forEach(item => {
            const el = document.getElementById(item.id);
            if (el) observer.observe(el);
        });
        return () => observer.disconnect();
    }, [items]);

    return (
        <aside style={{
            width: 'var(--toc-width)',
            minWidth: 'var(--toc-width)',
            height: 'calc(100vh - var(--nav-height))',
            overflowY: 'auto',
            position: 'sticky',
            top: 'var(--nav-height)',
            padding: '1.5rem 1.25rem',

        }}>
            <p style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                letterSpacing: '0.1rem',
                textTransform: 'uppercase',
                color: 'var(--text-dim)',
                marginBottom: '0.75rem',
            }}>On this page</p>

            <ul style= {{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.1rem' }}>
                {items.map(item => (
                    <li key = {item.id}>
                        <a href={`#${item.id}`} style={{
                            display: 'block',
                            fontSize: '0.82rem',
                            padding: '0.25rem 0.5rem',
                            paddingLeft: item.level === 3 ? '1.5rem' : '0.5rem',
                            color: active === item.id ? 'var(--accent-light)' : 'var(--text-dim)',
                            borderLeft: active === item.id ? '2px solid var(--accent)' : '2px solid transparent',
                            transition: 'all 0.12s',
                            textDecoration: 'none',
                        }}>
                            {item.label}
                        </a>
                    </li>
                ))}
            </ul>
        </aside>
    );
}
