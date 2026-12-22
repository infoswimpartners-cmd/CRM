import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Swim Partners LINE チャット',
    robots: { index: false, follow: false },
};

export default function LineChatLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <div className="h-dvh w-full overflow-hidden bg-slate-50 text-slate-900">
            {children}
        </div>
    );
}
