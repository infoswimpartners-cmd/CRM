import type { Metadata, Viewport } from 'next';
import { LineChatPwaProvider } from '@/components/line-chat/LineChatPwaInstall';

export const metadata: Metadata = {
    title: 'Swim Partners LINE チャット',
    applicationName: 'Swim Partners LINEチャット',
    description: 'Swim Partners 事務局・コーチ向け LINEチャット専用アプリ',
    manifest: '/manifest-line-chat.json',
    robots: { index: false, follow: false },
    icons: {
        icon: [
            { url: '/line-chat-icon-192.png', sizes: '192x192', type: 'image/png' },
            { url: '/line-chat-icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
        apple: [{ url: '/line-chat-icon-192.png', sizes: '192x192', type: 'image/png' }],
    },
    appleWebApp: {
        capable: true,
        statusBarStyle: 'default',
        title: 'SP LINE',
    },
};

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
    interactiveWidget: 'resizes-content',
    themeColor: '#06C755',
};

export default function LineChatLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <div className="h-dvh w-full overflow-hidden bg-slate-50 text-slate-900">
            <LineChatPwaProvider>{children}</LineChatPwaProvider>
        </div>
    );
}
