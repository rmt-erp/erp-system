// vendor-detail/VendorDetailHeader.tsx
'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import {
  Edit3, Trash2, Users, Phone, Mail, MapPin,
  Hotel, Truck, Plane, Compass, Globe, Zap, Package,
  Building2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Vendor } from '../../../../types/vendor';
import { Chip, STATUS_CFG } from './Shared';
import { Can } from '@/components/can';
import { useIsSales } from '@/hooks/use-is-sales';

const CATEGORY_ICON: Record<string, React.ElementType> = {
  'Hotel / Lodge':   Hotel,
  'Transport':       Truck,
  'Airline':         Plane,
  'Guide / Staff':   Compass,
  'DMC / Receptive': Globe,
  'Activity Supplier':        Zap,
  'Partner Inbound': Globe,
  'Miscellaneous':   Package,
};

export type AnyTabId =
  | 'dashboard' | 'inventory' | 'rates' | 'meals' | 'packages'
  | 'financial' | 'policies' | 'docs' | 'transport_pricing' | 'extras'
  | 'airline_rates' | 'activity_rates' | 'change-logs' | 'agent' | 'vehicle-details';

export interface Tab { id: AnyTabId; label: string; icon: React.ElementType }

interface Props {
  vendor: Vendor;
  vendorId: string;
  tabs: readonly Tab[];
  activeTab: AnyTabId;
  tabCounts: Record<string, number>;
  onTabChange: (tab: AnyTabId) => void;
  deleteConfirm: boolean;
  deleting: boolean;
  onDelete: () => void;
}

export function VendorDetailHeader({
  vendor, vendorId, tabs, activeTab, tabCounts, onTabChange,
  deleteConfirm, deleting, onDelete,
}: Props) {
  const router    = useRouter();
  const isSales   = useIsSales();
  const catName   = vendor.category?.name ?? '';
  const statusCfg = STATUS_CFG[vendor.status] ?? STATUS_CFG.pending;
  const CatIcon   = CATEGORY_ICON[catName] ?? Building2;
  const salesEmail = (vendor as any).salesEmail as string | undefined;

  return (
    <div className="shrink-0 bg-white border-b border-slate-200 shadow-sm">
      <div className={cn('h-0.5 w-full', statusCfg.bar)} />

      <div className="flex items-start gap-3 px-5 py-4">
        <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
          <CatIcon className="w-5 h-5 text-slate-500" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-baseline gap-2">
            <h1 className="text-base font-semibold text-slate-900 leading-tight">{vendor.name}</h1>
            {vendor.businessName && (
              <span className="text-xs text-slate-400 truncate hidden sm:inline">{vendor.businessName}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            <span className="text-[10px] font-mono text-slate-400 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200">
              {vendor.code}
            </span>
            <Chip className="bg-slate-50 text-slate-600 border-slate-200">{catName || 'Uncategorised'}</Chip>
            {vendor.starRating ? (
              <Chip className="bg-amber-50 text-amber-600 border-amber-200">
                {'★'.repeat(vendor.starRating)}{'☆'.repeat(5 - vendor.starRating)}
              </Chip>
            ) : null}
            {vendor.tier && (
              <Chip className="bg-slate-50 text-slate-700 border-slate-200">{vendor.tier}</Chip>
            )}
            <span className={cn(
              'inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border capitalize',
              statusCfg.badge,
            )}>
              <span className={cn('w-1.5 h-1.5 rounded-full', statusCfg.dot)} />
              {vendor.status}
            </span>
          </div>

          <div className="hidden md:flex flex-wrap items-center gap-3 mt-2">
            {vendor.contactPerson && (
              <span className="flex items-center gap-1 text-[11px] text-slate-500">
                <Users className="w-3 h-3 text-slate-400" />{vendor.contactPerson}
              </span>
            )}
            {vendor.phone && (
              <a href={`tel:${vendor.phone}`} className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 transition-colors">
                <Phone className="w-3 h-3 text-slate-400" />{vendor.phone}
              </a>
            )}
            {vendor.email && (
              <a href={`mailto:${vendor.email}`} className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 transition-colors">
                <Mail className="w-3 h-3 text-slate-400" />{vendor.email}
              </a>
            )}
            {salesEmail && (
              <a href={`mailto:${salesEmail}`} className="flex items-center gap-1 text-[11px] text-emerald-600 hover:text-emerald-800 transition-colors">
                <Mail className="w-3 h-3" />Sales
              </a>
            )}
            {vendor.city && (
              <span className="flex items-center gap-1 text-[11px] text-slate-500">
                <MapPin className="w-3 h-3 text-slate-400" />{vendor.city}
              </span>
            )}
          </div>
        </div>

        {/* Sales department: view-only — no Edit / Delete */}
        {!isSales && (
        <div className="flex items-center gap-2 shrink-0">
          <Can permission="vendors.edit">
            <button
              onClick={() => router.push(`/vendors/edit/${vendorId}`)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-700 transition-colors"
            >
              <Edit3 className="w-3 h-3" />
              <span className="hidden sm:inline">Edit</span>
            </button>
          </Can>
          <Can permission="vendors.delete">
            <button
              onClick={onDelete}
              disabled={deleting}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors',
                deleteConfirm
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'border border-slate-200 text-slate-500 hover:border-red-300 hover:text-red-600 hover:bg-red-50',
              )}
            >
              {deleting
                ? <span className="w-3 h-3 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                : <Trash2 className="w-3 h-3" />
              }
              <span className="hidden sm:inline">{deleteConfirm ? 'Confirm' : 'Delete'}</span>
            </button>
          </Can>
        </div>
        )}
      </div>

      {vendor.description && (
        <div className="px-5 pb-3">
          <p className="text-xs text-slate-500 leading-relaxed border-l-2 border-slate-200 pl-3">
            {vendor.description}
          </p>
        </div>
      )}

      {/* Tab bar */}
      <div className="flex overflow-x-auto border-t border-slate-100" style={{ scrollbarWidth: 'none' }}>
        {tabs.map(tab => {
          const count  = tabCounts[tab.id] ?? 0;
          const TIcon  = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onTabChange(tab.id as AnyTabId)}
              className={cn(
                'flex items-center gap-1.5 px-3 sm:px-4 py-2.5 text-[11px] font-medium whitespace-nowrap transition-all border-b-2 -mb-px shrink-0',
                active
                  ? 'text-slate-900 border-slate-900 bg-slate-50/60'
                  : 'text-slate-500 border-transparent hover:text-slate-700 hover:bg-slate-50',
              )}
            >
              <TIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xs:inline">{tab.label}</span>
              {count > 0 && (
                <span className={cn(
                  'text-[9px] font-semibold min-w-[15px] h-4 px-1 rounded inline-flex items-center justify-center tabular-nums',
                  active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500',
                )}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}