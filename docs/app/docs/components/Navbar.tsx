import Link from 'next/link';
import Image from 'next/image';
import SearchBox from './SearchBox';

export default function Navbar() {
    return (
        <header style = {{
            height: 'var(--nav-height)',
            background: 'var(--bg-nav)',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            padding: '0 1.5rem',
            position: 'sticky',
            top: 0,
            zIndex: 100,
            gap: '1rem',
        }}>
            <Link href="/docs/home" style={{
                color: 'var(--text)',
                textDecoration: 'none',
                fontFamily: 'var(--font-display)',
                fontWeight: 400,
                fontSize: '1.15rem',
                letterSpacing: '-0.04em',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
            }}>
                {/* the logo is black on transparent: shown white on the dark bar */}
                <Image src="/fjordranger-logo.png" alt="Fjord Ranger" width={22} height={22} style={{ filter: 'invert(1)' }} />
                Fjord Ranger Docs
            </Link>

            <div style={{ flex: 1 }} />

            <SearchBox />
        </header>
    )
}
