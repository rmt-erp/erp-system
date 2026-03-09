export default function CRMPage() {
    return (
        <div className="space-y-4">
            <h1 className="text-3xl font-bold tracking-tight">CRM</h1>
            <p className="text-muted-foreground">Manage leads, customers, and communications.</p>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                {/* Placeholder content */}
                <div className="rounded-xl border bg-card text-card-foreground shadow p-6">
                    <div className="text-sm font-medium">Total Customers</div>
                    <div className="text-2xl font-bold">0</div>
                </div>
            </div>
        </div>
    );
}
