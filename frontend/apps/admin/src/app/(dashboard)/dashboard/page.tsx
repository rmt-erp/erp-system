'use client';

import { UtensilsCrossed, ChefHat, BellRing, XCircle } from 'lucide-react';
import { FilterSidebar } from '@/components/layout/filter-sidebar';
import { OrderCard, OrderStatus } from '@/components/ui/order-card';

const stats = [
    { label: 'New orders', value: '18', icon: UtensilsCrossed, color: 'bg-indigo-600', textColor: 'text-indigo-100' },
    { label: 'On progress', value: '2', icon: ChefHat, color: 'bg-yellow-500', textColor: 'text-yellow-100' },
    { label: 'Ready to serve', value: '7', icon: BellRing, color: 'bg-emerald-500', textColor: 'text-emerald-100' },
    { label: 'Cancelled orders', value: '3', icon: XCircle, color: 'bg-red-500', textColor: 'text-red-100' },
];

const orders: any[] = [
    {
        id: '1',
        guestName: 'Alex Trie',
        guestImage: '',
        roomNumber: 'S-01',
        status: 'new' as OrderStatus,
        total: 27.50,
        items: [
            { name: 'Grilled salmon with vegetables', price: 18.50, quantity: 1 },
            { name: 'Garden salad', price: 6.00, quantity: 1 },
            { name: 'Iced Tea', price: 3.00, quantity: 2 },
        ],
        notes: 'No dressing on the salad.'
    },
    {
        id: '2',
        guestName: 'Jerome Bell',
        guestImage: '',
        roomNumber: 'D-08',
        status: 'on-progress' as OrderStatus,
        total: 31.00,
        items: [
            { name: 'Beef steak', price: 22.50, quantity: 1 },
            { name: 'Mashed potatoes', price: 5.00, quantity: 1 },
        ],
        notes: 'Steak well-done, no gravy on potatoes.'
    },
    {
        id: '3',
        guestName: 'Annette Black',
        guestImage: '',
        roomNumber: 'S-22',
        status: 'ready' as OrderStatus,
        total: 36.50,
        items: [
            { name: 'Chicken curry with basmati rice', price: 16.50, quantity: 1 },
            { name: 'Garden salad', price: 6.00, quantity: 1 },
            { name: 'Naan Bread', price: 4.00, quantity: 2 },
        ],
        notes: 'Mild spice level.'
    },
    {
        id: '4',
        guestName: 'Kristin Watson',
        guestImage: '',
        roomNumber: 'S-05',
        status: 'ready' as OrderStatus,
        total: 105.00,
        items: [
            { name: 'Seafood Platter', price: 85.00, quantity: 1 },
            { name: 'White Wine', price: 20.00, quantity: 1 },
        ],
    },
    {
        id: '5',
        guestName: 'Jenny Wilson',
        guestImage: '',
        roomNumber: 'S-12',
        status: 'on-progress' as OrderStatus,
        total: 21.00,
        items: [
            { name: 'Spaghetti Carbonara', price: 16.00, quantity: 1 },
            { name: 'Garlic Bread', price: 5.00, quantity: 1 },
        ],
    },
];

export default function DashboardPage() {
    return (
        <div className="space-y-8">
            {/* Page Header */}
            <div>
                <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">Restaurant</h1>
            </div>

            {/* Stats Row */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {stats.map((stat) => (
                    <div key={stat.label} className="relative overflow-hidden rounded-2xl bg-[#111827] text-white p-6 shadow-lg">
                        {/* Subtle Background Decoration */}
                        <div className="absolute top-0 right-0 -mt-4 -mr-4 h-24 w-24 rounded-full bg-white/5 blur-2xl" />

                        <div className="relative z-10">
                            <h3 className="text-sm font-medium text-gray-400">{stat.label}</h3>
                            <div className="mt-4 flex items-center justify-between">
                                <span className="text-4xl font-bold">{stat.value}</span>
                                <div className={`flex h-10 w-10 items-center justify-center rounded-full ${stat.color} bg-opacity-20 text-white shadow-sm`}>
                                    <stat.icon className="h-5 w-5" />
                                </div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            {/* Main Content Layout */}
            <div className="flex flex-col lg:flex-row gap-8">
                {/* Filters Sidebar */}
                <FilterSidebar />

                {/* Orders Grid */}
                <div className="flex-1">
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                        {orders.map((order) => (
                            <OrderCard
                                key={order.id}
                                id={order.id}
                                guestName={order.guestName}
                                guestImage={order.guestImage}
                                roomNumber={order.roomNumber}
                                status={order.status}
                                items={order.items}
                                total={order.total}
                                notes={order.notes}
                            />
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
