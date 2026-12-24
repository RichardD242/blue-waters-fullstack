'use client'

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';


import { pages } from './nav';

export default function SearchBox() {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const router = useRouter();

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                inputRef.current?.focus();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    const results = query.trim()
        ? pages.filter(p => p.label.toLowerCase().includes(query.trim().toLowerCase()))
        : [];

    const go = (href: string) => {
        router.push(href);
        setQuery('');
        setOpen(false);
        inputRef.current?.blur();
    };

    return (
        <div style={{ position: 'relative', minWidth: 220 }}>
            <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius)',
                padding: '0.35rem 0.75rem',
                fontSize: '0.82rem',
                color: 'var(--text-dim)',
            }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="11" cy="11" r="8" />
                    <path d="M21 21l-4.35-4.35" />
                </svg>

                <input
                    ref={inputRef}
                    value={query}
                    onChange={e => { setQuery(e.target.value); setOpen(true); }}
                    onFocus={() => setOpen(true)}
                    onBlur={() => setOpen(false)}
                    onKeyDown={e => { if (e.key === 'Enter' && results[0]) go(results[0].href); }}
                    placeholder="search docs"
                    style={{
                        background: 'transparent',
                        border: 'none',
                        outline: 'none',
                        color: 'var(--text)',
                        fontSize: '0.82rem',
                        fontFamily: 'inherit',
                        width: '100%',
                    }}
                />
            </div>

            {open && results.length > 0 && (
                <div style={{
                    position: 'absolute',
                    top: 'calc(100% + 0.4rem)',
                    left: 0,
                    right: 0,
                    background: 'var(--bg-hover)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius)',
                    overflow: 'hidden',
                    zIndex: 200,
                }}>
                    {results.map(r => (
                        <div
                            key={r.href}
                            onMouseDown={() => go(r.href)}
                            style={{
                                padding: '0.5rem 0.75rem',
                                fontSize: '0.85rem',
                                color: 'var(--text)',
                                cursor: 'pointer',
                            }}
                        >
                            {r.label}
                            <span style={{ marginLeft: '0.5rem', fontSize: '0.72rem', color: 'var(--text-dim)' }}>{r.group}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
