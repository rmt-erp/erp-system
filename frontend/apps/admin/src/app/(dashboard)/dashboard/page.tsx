"use client";

import { UtensilsCrossed, ChefHat, BellRing, XCircle } from "lucide-react";
import { FilterSidebar } from "@/components/layout/filter-sidebar";
import { OrderCard, OrderStatus } from "@/components/ui/order-card";

const stats = [
  {
    label: "New orders",
    value: "18",
    icon: UtensilsCrossed,
    color: "bg-indigo-600",
    textColor: "text-indigo-100",
  },
  {
    label: "On progress",
    value: "2",
    icon: ChefHat,
    color: "bg-yellow-500",
    textColor: "text-yellow-100",
  },
  {
    label: "Ready to serve",
    value: "7",
    icon: BellRing,
    color: "bg-emerald-500",
    textColor: "text-emerald-100",
  },
  {
    label: "Cancelled orders",
    value: "3",
    icon: XCircle,
    color: "bg-red-500",
    textColor: "text-red-100",
  },
];

const orders: any[] = [
  {
    id: "1",
    guestName: "Alex Trie",
    guestImage: "",
    roomNumber: "S-01",
    status: "new" as OrderStatus,
    total: 27.5,
    items: [
      { name: "Grilled salmon with vegetables", price: 18.5, quantity: 1 },
      { name: "Garden salad", price: 6.0, quantity: 1 },
      { name: "Iced Tea", price: 3.0, quantity: 2 },
    ],
    notes: "No dressing on the salad.",
  },
  {
    id: "2",
    guestName: "Jerome Bell",
    guestImage: "",
    roomNumber: "D-08",
    status: "on-progress" as OrderStatus,
    total: 31.0,
    items: [
      { name: "Beef steak", price: 22.5, quantity: 1 },
      { name: "Mashed potatoes", price: 5.0, quantity: 1 },
    ],
    notes: "Steak well-done, no gravy on potatoes.",
  },
  {
    id: "3",
    guestName: "Annette Black",
    guestImage: "",
    roomNumber: "S-22",
    status: "ready" as OrderStatus,
    total: 36.5,
    items: [
      { name: "Chicken curry with basmati rice", price: 16.5, quantity: 1 },
      { name: "Garden salad", price: 6.0, quantity: 1 },
      { name: "Naan Bread", price: 4.0, quantity: 2 },
    ],
    notes: "Mild spice level.",
  },
  {
    id: "4",
    guestName: "Kristin Watson",
    guestImage: "",
    roomNumber: "S-05",
    status: "ready" as OrderStatus,
    total: 105.0,
    items: [
      { name: "Seafood Platter", price: 85.0, quantity: 1 },
      { name: "White Wine", price: 20.0, quantity: 1 },
    ],
  },
  {
    id: "5",
    guestName: "Jenny Wilson",
    guestImage: "",
    roomNumber: "S-12",
    status: "on-progress" as OrderStatus,
    total: 21.0,
    items: [
      { name: "Spaghetti Carbonara", price: 16.0, quantity: 1 },
      { name: "Garlic Bread", price: 5.0, quantity: 1 },
    ],
  },
];

export default function DashboardPage() {
  return (
    <div className="container page-enter space-y-8 overflow-x-hidden">
      {/* Page Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Restaurant
        </h1>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="card-enter relative overflow-hidden rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-sm transition-all duration-200 hover:-translate-y-px hover:shadow-md"
          >
            {/* Subtle Background Decoration */}
            <div className="absolute -right-4 -top-4 h-24 w-24 rounded-full bg-primary/10 blur-2xl" />

            <div className="relative z-10">
              <h3 className="text-sm font-medium text-muted-foreground">
                {stat.label}
              </h3>
              <div className="mt-4 flex items-center justify-between">
                <span className="text-4xl font-bold">{stat.value}</span>
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-full ${stat.color} text-white shadow-sm ring-1 ring-border/40`}
                >
                  <stat.icon className="h-5 w-5" />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Main Content Layout */}
      <div className="flex flex-col gap-8 lg:flex-row">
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
