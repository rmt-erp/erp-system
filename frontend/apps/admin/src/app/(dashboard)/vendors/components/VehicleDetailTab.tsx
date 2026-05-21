'use client';

import { Phone, Mail, ExternalLink, FileText, Image, Truck, Users, X } from 'lucide-react';

// ─── Helper: resource link ────────────────────────────────────────────────────
function ResourceLink({ url }: { url: string }) {
  const filename = url.split('/').pop() ?? url;
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext);
  const isPDF   = ext === 'pdf';

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2 px-3 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 hover:border-stone-300 transition-colors group"
    >
      <span className="shrink-0">
        {isImage ? (
          <Image className="w-3.5 h-3.5 text-sky-500" />
        ) : isPDF ? (
          <FileText className="w-3.5 h-3.5 text-red-500" />
        ) : (
          <ExternalLink className="w-3.5 h-3.5 text-stone-400" />
        )}
      </span>
      <span className="text-xs font-medium text-stone-700 truncate max-w-[160px]">{filename}</span>
      <ExternalLink className="w-3 h-3 text-stone-300 group-hover:text-stone-500 ml-auto shrink-0 transition-colors" />
    </a>
  );
}

// ─── Helper: person profile card ──────────────────────────────────────────────
function PersonCard({
  person,
  role,
  accentCls,
  dotCls,
  bgCls,
  borderCls,
}: {
  person: any;
  role: string;
  accentCls: string;
  dotCls: string;
  bgCls: string;
  borderCls: string;
}) {
  if (!person) return null;

  const resources: string[] = Array.isArray(person.resourceUrls)
    ? person.resourceUrls.filter(Boolean)
    : [];

  return (
    <div className={`rounded-2xl border overflow-hidden shadow-sm ${bgCls} ${borderCls}`}>
      {/* Header */}
      <div className={`px-5 py-4 border-b ${borderCls} flex items-center gap-3`}>
        {/* Avatar */}
        <div className="relative shrink-0">
          {person.imageUrl ? (
            <img
              src={person.imageUrl}
              alt={person.name}
              className="w-14 h-14 rounded-2xl object-cover border-2 border-white shadow-md"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = 'none';
                (e.target as HTMLImageElement).nextElementSibling?.classList.remove('hidden');
              }}
            />
          ) : null}
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center text-xl font-bold border-2 border-white shadow-md ${accentCls} ${person.imageUrl ? 'hidden' : ''}`}
          >
            {person.name?.charAt(0)?.toUpperCase() ?? '?'}
          </div>
          {/* Online indicator dot */}
          <div className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white ${dotCls}`} />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-stone-900 leading-tight">{person.name}</p>
          <p className={`text-[11px] font-semibold mt-0.5 ${accentCls.replace('bg-', 'text-').split(' ')[1] ?? 'text-stone-500'}`}>
            {role}
          </p>
        </div>
      </div>

      {/* Contact details */}
      <div className="px-5 py-4 space-y-2.5">
        {person.phone && (
          <a
            href={`tel:${person.phone}`}
            className="flex items-center gap-2.5 text-sm text-stone-700 hover:text-stone-900 transition-colors group"
          >
            <div className="w-7 h-7 rounded-lg bg-white border border-stone-200 flex items-center justify-center shrink-0 group-hover:border-stone-300 transition-colors">
              <Phone className="w-3.5 h-3.5 text-stone-500" />
            </div>
            <span className="font-medium">{person.phone}</span>
          </a>
        )}
        {person.email && (
          <a
            href={`mailto:${person.email}`}
            className="flex items-center gap-2.5 text-sm text-stone-700 hover:text-stone-900 transition-colors group"
          >
            <div className="w-7 h-7 rounded-lg bg-white border border-stone-200 flex items-center justify-center shrink-0 group-hover:border-stone-300 transition-colors">
              <Mail className="w-3.5 h-3.5 text-stone-500" />
            </div>
            <span className="font-medium truncate">{person.email}</span>
          </a>
        )}

        {!person.phone && !person.email && (
          <p className="text-xs text-stone-400 italic">No contact details on file.</p>
        )}

        {/* Resources */}
        {resources.length > 0 && (
          <div className="pt-2 border-t border-stone-100">
            <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-2">
              Documents & Resources
            </p>
            <div className="flex flex-col gap-1.5">
              {resources.map((url, i) => (
                <ResourceLink key={i} url={url} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── VehicleDetailsTab ────────────────────────────────────────────────────────
export function VehicleDetailsTab({
  vendor,
  roadCaptainDetails,
  vehicleConsultantDetail,
}: {
  vendor: any;
  /** Array of resolved road captain detail objects (from API), keyed by id */
  roadCaptainDetails?: any[];
  vehicleConsultantDetail: any | null;
}) {
  // Support both multi-vehicle array and legacy single-vehicle fields
  const vehicles: { vehicleNumber?: string; vehicleTypeName?: string; vehicleTypeId?: string }[] =
    Array.isArray(vendor.vehicles) && vendor.vehicles.length > 0
      ? vendor.vehicles
      : vendor.vehicleNumber || vendor.vehicleTypeName
      ? [{ vehicleNumber: vendor.vehicleNumber, vehicleTypeName: vendor.vehicleTypeName }]
      : [];

  // Support both multi-RC arrays and legacy single RC fields
  const rcIds: string[]   = Array.isArray(vendor.roadCaptainIds)   ? vendor.roadCaptainIds   : vendor.roadCaptainId   ? [vendor.roadCaptainId]   : [];
  const rcNames: string[] = Array.isArray(vendor.roadCaptainNames) ? vendor.roadCaptainNames : vendor.roadCaptainName ? [vendor.roadCaptainName] : [];

  // Build road captain list: prefer detail objects from API, fall back to name-only
  const roadCaptains = rcIds.length > 0
    ? rcIds.map((id, idx) => {
        const detail = Array.isArray(roadCaptainDetails) ? roadCaptainDetails.find((d: any) => d?.id === id) : null;
        return detail ?? { name: rcNames[idx] ?? id, phone: vendor.roadCaptainPhone };
      })
    : rcNames.map(name => ({ name, phone: vendor.roadCaptainPhone }));

  const vehicleConsultantName = vendor.vehicleConsultantName;
  const hasVehicles  = vehicles.length > 0;
  const hasRC        = roadCaptains.length > 0;
  const hasVC        = vehicleConsultantName || vehicleConsultantDetail;

  if (!hasVehicles && !hasRC && !hasVC) {
    return (
      <div className="flex flex-col items-center justify-center py-16 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50/50">
        <Truck className="w-8 h-8 text-stone-200 mb-3" />
        <p className="text-xs text-stone-400 font-medium">No vehicle details configured.</p>
        <p className="text-[11px] text-stone-300 mt-1">Edit this vendor to add vehicle & crew information.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">

      {/* Vehicle Info Card — multi */}
      {hasVehicles && (
        <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-100">
            <Truck className="w-3.5 h-3.5 text-stone-400 shrink-0" />
            <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Vehicle Information</span>
            <span className="ml-auto text-[10px] text-stone-400">{vehicles.length} vehicle{vehicles.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="divide-y divide-stone-100">
            {vehicles.map((v, idx) => (
              <div key={idx} className="p-4">
                <div className="flex items-center gap-2 mb-3">
                  <span className="w-5 h-5 rounded-full bg-stone-100 text-stone-500 flex items-center justify-center text-[10px] font-bold shrink-0">
                    {idx + 1}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Vehicle {idx + 1}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {v.vehicleNumber && (
                    <div className="col-span-1">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-1">
                        Vehicle Number
                      </p>
                      <p className="text-sm font-bold text-stone-800 font-mono bg-stone-50 border border-stone-200 px-3 py-2 rounded-xl inline-block">
                        {v.vehicleNumber}
                      </p>
                    </div>
                  )}
                  {v.vehicleTypeName && (
                    <div className="col-span-1">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-1">
                        Vehicle Type
                      </p>
                      <p className="text-sm font-semibold text-stone-700 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-xl inline-block">
                        {v.vehicleTypeName}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Road Captains — multi */}
      {hasRC && (
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-3 px-0.5">
            Road Captain{roadCaptains.length !== 1 ? 's' : ''}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {roadCaptains.map((rc, idx) => (
              <PersonCard
                key={idx}
                person={rc}
                role="Road Captain"
                accentCls="bg-sky-100 text-sky-700"
                dotCls="bg-sky-400"
                bgCls="bg-sky-50/40"
                borderCls="border-sky-200"
              />
            ))}
          </div>
        </div>
      )}

      {/* Vehicle Consultant */}
      {hasVC && (
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-3 px-0.5">
            Assigned Crew
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <PersonCard
              person={
                vehicleConsultantDetail ?? {
                  name: vehicleConsultantName,
                }
              }
              role="Travel Consultant"
              accentCls="bg-violet-100 text-violet-700"
              dotCls="bg-violet-400"
              bgCls="bg-violet-50/40"
              borderCls="border-violet-200"
            />
          </div>
        </div>
      )}
    </div>
  );
}