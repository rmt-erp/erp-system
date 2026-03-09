import { Header } from '@/components/layout/header';

export default function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <div className="min-h-screen bg-gray-50/50 dark:bg-[#0B1121]">
            <Header />
            <main className="mx-auto max-w-[1600px] p-6 lg:p-8">
                {children}
            </main>
        </div>
    );
}
