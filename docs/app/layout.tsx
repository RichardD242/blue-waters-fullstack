import type { Metadata } from 'next';
import { Inter, PT_Serif } from 'next/font/google';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });
const serif = PT_Serif({ subsets: ['latin'], weight: '400', display: 'swap', variable: '--font-serif' });

export const metadata: Metadata = {
    title: 'fjord ranger docs',
    description: 'documentation for fjord ranger, a calm personal desktop browser with an offline workspace',
    icons: { icon: '/fjordranger-logo.png' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" className={`${inter.variable} ${serif.variable}`}>
            <body style={{ margin: 0 }}>{children}</body>
        </html>
    );
}
