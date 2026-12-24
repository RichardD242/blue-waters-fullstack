import Link from 'next/link';

interface DocPageProps {
    title: string;
    description?: string;
    breadcrumb?: string[];
    prevPage?: { label: string; href: string };
    nextPage?: { label: string; href: string };
    children: React.ReactNode;
}

export default function DocPage({ title, description, breadcrumb, prevPage, nextPage, children }: DocPageProps) {
    return (
        <article style={{ flex: 1, minWidth: 0 , padding: '2.5rem 3rem', maxWidth: 820}}>
            {breadcrumb && (
                <nav style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: '0.8rem',
                    color: 'var(--text-dim)',
                    marginBottom: '1.5rem',
                }}>
                    {breadcrumb.map((crumb, i) => (
                        <span key={i} style = {{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            {i > 0 && <span style={{ opacity: 0.4 }}>/</span>}
                            <span>{crumb}</span>
                        </span>
                    ))}
                </nav>
            )}

            <div style = {{ borderBottom: '1px solid var(--border)', paddingBottom: '1.75rem', marginBottom: '2rem' }}>
                <h1 style= {{ fontSize: '2rem', fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.2, marginBottom: description ? '0.75rem' : 0 }}>
                    {title}
                </h1>
                {description && <p style={{ fontSize: '1rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>{description}</p>}
            </div>

            <div style={{ fontSize: '0.95rem', lineHeight: 1.75, color: 'var(--text)' }}>
                {children}
            </div>

            {(prevPage || nextPage) && (

                <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginTop: '3rem',
                    paddingTop: '1.5rem',
                    borderTop: '1px solid var(--border)',
                    gap: '1rem',
                }}>
                
                {prevPage ? (
                    <Link href={prevPage.href} style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.2rem',
                        padding: '0.75rem 1rem',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius)',
                        flex: 1,
                        textDecoration: 'none',
                        
                    }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.08rem' }}>Previous</span>
                        <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text)' }}>{prevPage.label}</span>
                    </Link>
                ) : <div style={{ flex: 1 }} />}
                {nextPage && (
                    <Link href={nextPage.href} style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.2rem',
                        padding: '0.75rem 1rem',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius)',
                        flex: 1,
                        textAlign: 'right',
                        textDecoration: 'none',
                    }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.08rem' }}>Next</span>
                        <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text)' }}>{nextPage.label}</span>
                    </Link>
                )}
                </div>
            )}
        </article>
    );
}
                    
