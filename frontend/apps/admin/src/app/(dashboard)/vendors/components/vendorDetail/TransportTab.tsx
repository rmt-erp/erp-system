// vendor-detail/TransportTabs.tsx
// TransportPricingTab and VehicleDetailsTab
'use client';

import React from 'react';
import {
  Truck, MapPin, Phone, Mail, User, Car, Info,
  ExternalLink, Building2, Star,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Vendor } from '../../../../types/vendor';
import { SectionCard, EmptyState, KV } from './Shared';

// ── Transport Pricing Tab ─────────────────────────────────────────────────────
// Displays the new transportVendorRates table (from linked service or vendor itself)
// Handles both STANDARD and LOCAL_VEHICLE partner types

function PricingCell({ usd, label }: { usd: number; label: string }) {
  if (!usd) {
    return (
      <div className="rounded px-2 py-1.5 text-xs text-center bg-slate-50 text-slate-300 border border-slate-100">—</div>
    );
  }
  return (
    <div className="rounded px-2 py-1.5 text-center bg-white border border-slate-200">
      <div className="text-[9px] font-semibold text-slate-400 uppercase tracking-widest">{label}</div>
      <div className="text-xs font-semibold text-slate-700 tabular-nums">${usd.toLocaleString()}</div>
    </div>
  );
}

interface TransportPricingTabProps {
  rates: any[];
  linkedServiceVendor?: any | null;
}

export function TransportPricingTab({ rates, linkedServiceVendor }: TransportPricingTabProps) {
  if (!rates || rates.length === 0) {
    return (
      <div className="space-y-4">
        {linkedServiceVendor && (
          <LinkedServiceBanner vendor={linkedServiceVendor} />
        )}
        <EmptyState icon={<Truck className="w-8 h-8" />} text="No transport pricing configured." />
      </div>
    );
  }

  const localRates    = rates.filter(r => r.partnerType === 'LOCAL_VEHICLE');
  const standardRates = rates.filter(r => r.partnerType !== 'LOCAL_VEHICLE');

  // Build vehicle column map from standard rates
  const vehicleColMap = new Map<string, string>();
  for (const r of standardRates) {
    const id = r.vehicleTypeId ?? r.vehicleTypeName ?? '';
    if (id) vehicleColMap.set(id, r.vehicleTypeName ?? id);
  }
  const vehicleCols = Array.from(vehicleColMap.entries());

  // Group standard rates by service name
  const serviceGroups = new Map<string, any[]>();
  for (const r of standardRates) {
    const key = r.serviceName ?? 'Unnamed';
    if (!serviceGroups.has(key)) serviceGroups.set(key, []);
    serviceGroups.get(key)!.push(r);
  }
  const serviceList = Array.from(serviceGroups.keys());

  // Group local rates by service name
  const localGroups = new Map<string, any>();
  for (const r of localRates) {
    const key = r.serviceName ?? 'Unnamed';
    if (!localGroups.has(key)) localGroups.set(key, r);
  }

  return (
    <div className="space-y-5">
      {linkedServiceVendor && (
        <LinkedServiceBanner vendor={linkedServiceVendor} />
      )}

      {/* Standard vehicle rates */}
      {serviceList.length > 0 && (
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-3 bg-slate-50 border-b border-slate-200">
            <Truck className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex-1">
              Route × Vehicle Pricing
            </span>
            <span className="text-[10px] bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-500">
              {standardRates.length} rates
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-max border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase sticky left-0 bg-slate-50 min-w-[180px] border-r border-slate-200 z-20">
                    Service / Route
                  </th>
                  {vehicleCols.map(([id, name]) => (
                    <th key={id} className="px-4 py-2.5 text-center text-[10px] font-semibold tracking-widest text-slate-600 uppercase min-w-[140px] border-r border-slate-100 last:border-r-0">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {serviceList.map((serviceName, sIdx) => {
                  const firstRow = standardRates.find(r => r.serviceName === serviceName);
                  return (
                    <tr key={serviceName} className={cn('border-b border-slate-100 last:border-0', sIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/30')}>
                      <td className="px-4 py-3 sticky left-0 border-r border-slate-100 z-10" style={{ background: sIdx % 2 === 0 ? '#ffffff' : '#f9f9f8' }}>
                        <p className="text-sm font-medium text-slate-800 break-words max-w-[160px]">{serviceName}</p>
                        <div className="flex flex-wrap gap-1.5 mt-0.5">
                          {firstRow?.partnerType && (
                            <span className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider">
                              {firstRow.partnerType.replace(/_/g, ' ')}
                            </span>
                          )}
                          {firstRow?.km && (
                            <span className="text-[9px] text-slate-400">
                              {firstRow.km} km
                            </span>
                          )}
                        </div>
                      </td>
                      {vehicleCols.map(([vehicleId]) => {
                        const row = standardRates.find(r =>
                          r.serviceName === serviceName &&
                          (r.vehicleTypeId === vehicleId || r.vehicleTypeName === vehicleId)
                        );
                        const usd = Math.ceil(Number(row?.totalUsd ?? 0));
                        return (
                          <td key={vehicleId} className="px-3 py-2.5 border-r border-slate-100 last:border-r-0">
                            {usd > 0 ? (
                              <div className="flex flex-col gap-1">
                                <div className="bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-center">
                                  <div className="text-xs font-semibold text-slate-700 tabular-nums">
                                    ${usd.toLocaleString()}
                                  </div>
                                  <div className="text-[9px] text-slate-400">USD</div>
                                </div>
                                {row?.totalNpr && Number(row.totalNpr) > 0 && (
                                  <div className="text-[9px] text-slate-400 text-center tabular-nums">
                                    NPR {Math.ceil(Number(row.totalNpr)).toLocaleString()}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="text-center text-slate-200 text-base py-1">—</div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Local vehicle rates */}
      {localGroups.size > 0 && (
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-3 bg-slate-50 border-b border-slate-200">
            <Car className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex-1">
              Local Vehicle Rates
            </span>
            <span className="text-[10px] bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-500">
              {localGroups.size} services
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[500px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase min-w-[180px]">
                    Service
                  </th>
                  <th className="px-4 py-2.5 text-center text-[10px] font-semibold tracking-widest text-slate-600 uppercase min-w-[150px] border-l border-slate-100">
                    Per Person (USD)
                  </th>
                  <th className="px-4 py-2.5 text-center text-[10px] font-semibold tracking-widest text-slate-600 uppercase min-w-[180px] border-l border-slate-100">
                    Vehicle Reservation (USD)
                  </th>
                </tr>
              </thead>
              <tbody>
                {Array.from(localGroups.entries()).map(([serviceName, row], sIdx) => {
                  const ppUsd  = Math.ceil(Number(row.perPersonTotalUsd ?? row.totalUsd ?? 0));
                  const resUsd = Math.ceil(Number(row.reservationTotalUsd ?? 0));
                  return (
                    <tr key={serviceName} className={cn('border-b border-slate-100 last:border-0', sIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/30')}>
                      <td className="px-4 py-3 font-medium text-slate-800">{serviceName}</td>
                      <td className="px-3 py-2.5 border-l border-slate-100">
                        {ppUsd > 0 ? (
                          <div className="bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-center">
                            <div className="text-xs font-semibold text-slate-700 tabular-nums">${ppUsd.toLocaleString()}</div>
                          </div>
                        ) : <div className="text-center text-slate-200 text-base">—</div>}
                      </td>
                      <td className="px-3 py-2.5 border-l border-slate-100">
                        {resUsd > 0 ? (
                          <div className="bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-center">
                            <div className="text-xs font-semibold text-slate-700 tabular-nums">${resUsd.toLocaleString()}</div>
                          </div>
                        ) : <div className="text-center text-slate-200 text-base">—</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Linked service banner ─────────────────────────────────────────────────────
function LinkedServiceBanner({ vendor }: { vendor: any }) {
  return (
    <div className="flex items-center gap-3 p-4 bg-sky-50 border border-sky-200 rounded-xl">
      <div className="w-8 h-8 rounded-lg bg-sky-100 border border-sky-200 flex items-center justify-center shrink-0">
        <ExternalLink className="w-4 h-4 text-sky-600" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold text-sky-900">Rates from Linked Service</p>
        <p className="text-sm font-medium text-sky-800 truncate">{vendor.name}</p>
        {vendor.city && <p className="text-[11px] text-sky-600">{vendor.city}</p>}
      </div>
      {vendor.code && (
        <span className="text-[10px] font-mono text-sky-500 bg-sky-100 px-2 py-1 rounded border border-sky-200 shrink-0">
          {vendor.code}
        </span>
      )}
    </div>
  );
}

// ── Vehicle Details Tab ───────────────────────────────────────────────────────
interface VehicleDetailsTabProps {
  vendor: Vendor;
  roadCaptainDetails?: any[];
  /** @deprecated use roadCaptainDetails */
  roadCaptainDetail?: any | null;
  vehicleConsultantDetail?: any | null;
}

export function VehicleDetailsTab({
  vendor,
  roadCaptainDetails,
  roadCaptainDetail,
  vehicleConsultantDetail,
}: VehicleDetailsTabProps) {
  // Multi-vehicle support
  // Multi-vehicle support
  const vehicles: { vehicleNumber?: string; vehicleTypeName?: string; roadCaptainId?: string; roadCaptainName?: string }[] =
    Array.isArray((vendor as any).vehicles) && (vendor as any).vehicles.length > 0
      ? (vendor as any).vehicles
      : (vendor as any).vehicleNumber || (vendor as any).vehicleTypeName
      ? [{ vehicleNumber: (vendor as any).vehicleNumber, vehicleTypeName: (vendor as any).vehicleTypeName }]
      : [];

  // All resolved RC detail objects (from API), used to enrich per-vehicle RC display
  const allRcDetails = roadCaptainDetails ?? (roadCaptainDetail ? [roadCaptainDetail] : []);

  const vehicleConsultantName = (vendor as any).vehicleConsultantName;
  const hasVehicles = vehicles.length > 0;
  const hasCrew     = vehicleConsultantName || vehicleConsultantDetail;

  if (!hasVehicles && !hasCrew) {
    return (
      <EmptyState
        icon={<Truck className="w-8 h-8" />}
        text="No vehicle or crew details configured."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Vehicle information — with Road Captain per vehicle */}
      {hasVehicles && (
        <SectionCard
          title={`Vehicle Information${vehicles.length > 1 ? ` (${vehicles.length})` : ''}`}
          icon={<Car className="w-3.5 h-3.5" />}
        >
          <div className="divide-y divide-slate-100 -mx-4">
            {vehicles.map((v, idx) => {
              // Resolve road captain for this vehicle: prefer full detail object, fall back to name
              const rcDetail = v.roadCaptainId
                ? allRcDetails.find((d: any) => d?.id === v.roadCaptainId)
                : null;
              const rcName = rcDetail
                ? ([rcDetail.firstName, rcDetail.lastName].filter(Boolean).join(' ') || rcDetail.name)
                : v.roadCaptainName;
              const rcPhone = rcDetail?.phone ?? rcDetail?.mobile;
              const rcEmail = rcDetail?.email ?? rcDetail?.workEmail;

              return (
                <div key={idx} className="px-4 py-3 first:pt-0">
                  {vehicles.length > 1 && (
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Vehicle {idx + 1}</p>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4">
                    {v.vehicleNumber && <KV label="Vehicle Number" value={v.vehicleNumber} mono />}
                    {v.vehicleTypeName && <KV label="Vehicle Type" value={v.vehicleTypeName} />}
                    {idx === 0 && (vendor as any).vehicleCapacity && (
                      <KV label="Capacity" value={`${(vendor as any).vehicleCapacity} pax`} />
                    )}
                    {idx === 0 && (vendor as any).vehicleYear && (
                      <KV label="Year" value={(vendor as any).vehicleYear} />
                    )}
                    {idx === 0 && (vendor as any).vehiclePlate && (
                      <KV label="Plate No." value={(vendor as any).vehiclePlate} mono />
                    )}
                  </div>

                  {/* Road Captain inline — shown only if assigned */}
                  {rcName && (
                    <div className="mt-3 pt-3 border-t border-slate-100">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Road Captain</p>
                      <PersonCard
                        person={rcDetail ?? { name: rcName, phone: rcPhone }}
                        phone={rcPhone}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </SectionCard>
      )}

      {/* Vehicle Consultant / Sales Person */}
      {(vehicleConsultantName || vehicleConsultantDetail) && (
        <SectionCard
          title="Vehicle Consultant"
          icon={<Building2 className="w-3.5 h-3.5" />}
        >
          {vehicleConsultantDetail ? (
            <PersonCard person={vehicleConsultantDetail} />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4">
              {vehicleConsultantName && <KV label="Name" value={vehicleConsultantName} />}
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
}

function PersonCard({ person, phone }: { person: any; phone?: string }) {
  const displayPhone = phone ?? person.phone ?? person.mobile;
  const displayEmail = person.email ?? person.workEmail;
  const displayName  = [person.firstName, person.lastName].filter(Boolean).join(' ') || person.name || '—';

  return (
    <div className="flex items-start gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
      <div className="w-9 h-9 rounded-lg bg-slate-200 border border-slate-300 flex items-center justify-center shrink-0 text-slate-600 font-semibold text-sm">
        {displayName.charAt(0).toUpperCase()}
      </div>
      <div className="flex-1 min-w-0 space-y-1">
        <p className="text-sm font-semibold text-slate-800">{displayName}</p>
        {person.designation && (
          <p className="text-[11px] text-slate-500">{person.designation}</p>
        )}
        <div className="flex flex-wrap gap-3 mt-1.5">
          {displayPhone && (
            <a href={`tel:${displayPhone}`} className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 transition-colors">
              <Phone className="w-3 h-3" />{displayPhone}
            </a>
          )}
          {displayEmail && (
            <a href={`mailto:${displayEmail}`} className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 transition-colors">
              <Mail className="w-3 h-3" />{displayEmail}
            </a>
          )}
        </div>
      </div>
      {person.rating && (
        <div className="flex items-center gap-0.5 shrink-0">
          {Array.from({ length: 5 }).map((_, i) => (
            <Star
              key={i}
              className={cn('w-3 h-3', i < person.rating ? 'text-amber-400 fill-amber-400' : 'text-slate-200')}
            />
          ))}
        </div>
      )}
    </div>
  );
}