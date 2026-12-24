import './components/docs.css'
import Navbar from './components/Navbar'
import Sidebar from './components/Sidebar'

export default function DocsLayout({ children }: { children: React.ReactNode }) {
    return (
        <div style={{
            display: 'flex',
            flexDirection: 'column',
            minHeight: '100vh',
            fontFamily: 'var(--font)',
            background: 'var(--bg)',
            color: 'var(--text)',
        }}>
            <Navbar />
            <div style={{ display: 'flex', flex: 1 }}>
                <Sidebar />
                {children}
            </div>
        </div>
    )
}
