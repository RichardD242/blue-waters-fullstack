'use client'
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { nav } from './nav';

export default function Sidebar() {
    const path = usePathname();
    return (
        <aside style={{
            width: 'var(--sidebar-width)',
            minWidth: 'var(--sidebar-width)',
            height: 'calc(100vh - var(--nav-height))',
            overflowY: 'auto',
            background: 'var(--bg-sidebar)',
            borderRight: '1px solid var(--border)',
            position: 'sticky',
            top: 'var(--nav-height)',
            display: 'flex',
            flexDirection: 'column',
            padding: '1.25rem 0',

        }}>
            {nav.map(group => (
                <div key={group.label} style={{ marginBottom: '1.5rem' }}>
                    <div style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        color: 'var(--text-dim)',
                        textTransform: 'uppercase',
                        padding: '0 1.25rem',
                        marginBottom: '0.4rem',
                        letterSpacing: '0.1rem',
                    }}>
                        {group.label}
                    </div>
                    {group.items.map(item => {
                        const active = path === item.href;
                        return (
                            <Link key={item.href} href={item.href} style={{
                                display: 'flex',
                                alignItems: 'center',
                                padding: '0.38rem 1.25rem',
                                fontSize: '0.9rem',
                                background: active ? 'var(--accent-glow)' : 'transparent',
                                borderLeft: active ? '2px solid var(--accent)' : '2px solid transparent',
                                color: active ? 'var(--text)' : 'var(--text-muted)',
                                fontWeight: active ? 600 : 400,
                                transition: 'all 0.12s',
                            }}>
                                {item.label}
                            </Link>
                        );
                    })}
                </div>
            ))}
        </aside>
    );
}
