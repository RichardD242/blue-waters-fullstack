import Image from 'next/image';
import Link from 'next/link';

export default function DocsHomePage() {
    return (
        <div style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            gap: '1.5rem',
            padding: '4rem 2rem',
        }}>
            <Image src="/fjordranger-logo.png" alt="Fjord Ranger" width={72} height={72} style={{ filter: 'invert(1)' }} />
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '3.25rem', fontWeight: 400, letterSpacing: '-0.08em', lineHeight: 1, color: 'var(--text)' }}>Fjord Ranger Docs</h1>
            <p style={{ fontSize: '1.15rem', color: 'var(--text-muted)', maxWidth: '600px' }}>
                welcome to the fjord ranger docs. a calm personal desktop browser with two environments, a private mode and an offline workspace
            </p>
            <Link href="/docs/getting-started" style={{
                background: 'var(--accent)',
                color: '#fff',
                padding: '0.65rem 1.5rem',
                borderRadius: 'var(--radius)',
                fontWeight: 600,
                fontSize: '0.95rem',
                textDecoration: 'none',
            }}>
                Get Started
            </Link>
        </div>
    );
}
