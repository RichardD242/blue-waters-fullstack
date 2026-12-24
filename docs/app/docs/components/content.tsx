// the text styles every docs page uses (the same as in the arquenix docs)
import Docpage from './Docpage';
import Tableofcontents from './Tableofcontents';
import { neighbours, pages } from './nav';

const h2Style: React.CSSProperties = { fontSize: '1.35rem', fontWeight: 700, letterSpacing: '-0.02rem', marginBottom: '0.85rem', paddingTop: '0.25rem', color: 'var(--text)' };
const h3Style: React.CSSProperties = { fontSize: '1.05rem', fontWeight: 600, marginBottom: '0.5rem', marginTop: '1.25rem', color: 'var(--text)' };
const pStyle: React.CSSProperties = { color: 'var(--text-muted)', marginBottom: '0.75rem' };
const ulStyle: React.CSSProperties = { color: 'var(--text-muted)', marginBottom: '0.75rem', paddingLeft: '1.25rem' };
const liStyle: React.CSSProperties = { marginBottom: '0.25rem' };
const preStyle: React.CSSProperties = { background: '#0b1120', padding: '1rem 1.25rem', borderRadius: 'var(--radius)', border: '1px solid var(--border)', fontSize: '0.85em', fontFamily: 'monospace', color: '#a5b4fc', overflowX: 'auto', whiteSpace: 'pre', marginBottom: '0.75rem' };
const codeStyle: React.CSSProperties = { background: '#0b1120', padding: '0.1rem 0.35rem', borderRadius: '4px', border: '1px solid var(--border)', fontSize: '0.82em', fontFamily: 'monospace', color: '#a5b4fc' };
const calloutStyle: React.CSSProperties = { marginTop: '1.25rem', marginBottom: '0.75rem', background: 'var(--accent-glow)', border: '1px solid rgba(42,60,228,0.35)', borderRadius: 'var(--radius)', padding: '0.85rem 1rem', fontSize: '0.88rem', color: 'var(--text-muted)' };
const tableStyle: React.CSSProperties = { width: '100%', borderCollapse: 'collapse', marginBottom: '0.75rem', fontSize: '0.9rem' };
const cellStyle: React.CSSProperties = { borderBottom: '1px solid var(--border)', padding: '0.5rem 0.75rem', textAlign: 'left', color: 'var(--text-muted)', verticalAlign: 'top' };

export const Section = ({ children }: { children: React.ReactNode }) => <section style={{ marginBottom: '2.5rem' }}>{children}</section>;
export const H2 = ({ id, children }: { id: string; children: React.ReactNode }) => <h2 id={id} style={h2Style}>{children}</h2>;
export const H3 = ({ children }: { children: React.ReactNode }) => <h3 style={h3Style}>{children}</h3>;
export const P = ({ children }: { children: React.ReactNode }) => <p style={pStyle}>{children}</p>;
export const Ul = ({ items }: { items: React.ReactNode[] }) => (
    <ul style={ulStyle}>
        {items.map((item, i) => <li key={i} style={liStyle}>{item}</li>)}
    </ul>
);
export const Pre = ({ children }: { children: string }) => <pre style={preStyle}>{children}</pre>;
export const Code = ({ children }: { children: React.ReactNode }) => <code style={codeStyle}>{children}</code>;
export const Callout = ({ children }: { children: React.ReactNode }) => <div style={calloutStyle}>{children}</div>;
export const Table = ({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) => (
    <table style={tableStyle}>
        <thead>
            <tr>{head.map(h => <th key={h} style={{ ...cellStyle, color: 'var(--text)', fontWeight: 600 }}>{h}</th>)}</tr>
        </thead>
        <tbody>
            {rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} style={cellStyle}>{cell}</td>)}</tr>)}
        </tbody>
    </table>
);
export const Banner = ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} style={{ width: '100%', borderRadius: 'var(--radius)', background: '#fff', marginBottom: '1rem' }} />
);

/** a docs page: breadcrumb and previous / next come from nav.ts */
export function Page({ href, title, description, toc, children }: {
    href: string;
    title: string;
    description?: string;
    toc: { id: string; label: string; level?: number }[];
    children: React.ReactNode;
}) {
    const page = pages.find(p => p.href === href);
    const { prevPage, nextPage } = neighbours(href);
    return (
        <div style={{ display: 'flex', flex: 1 }}>
            <Docpage
                title={title}
                description={description}
                breadcrumb={page ? [page.group, page.label] : undefined}
                prevPage={prevPage && { label: prevPage.label, href: prevPage.href }}
                nextPage={nextPage && { label: nextPage.label, href: nextPage.href }}
            >
                {children}
            </Docpage>
            <Tableofcontents items={toc.map(t => ({ ...t, level: t.level ?? 2 }))} />
        </div>
    );
}
