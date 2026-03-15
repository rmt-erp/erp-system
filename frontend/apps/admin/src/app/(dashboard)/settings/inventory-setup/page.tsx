'use client';

import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { Loader2, X, GripVertical } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
    useVendorCategories, useCreateVendorCategory, useDeleteVendorCategory,
    useRoomTypes, useCreateRoomType, useDeleteRoomType,
    useVehicleTypes, useCreateVehicleType, useDeleteVehicleType,
    usePermitTypes, useCreatePermitType, useDeletePermitType,
    useProductTypes, useCreateProductType, useDeleteProductType,
    useMealPlans, useCreateMealPlan, useDeleteMealPlan,
    useDestinationCodes, useCreateDestinationCode, useDeleteDestinationCode,
    useWorldAreaCodes, useCreateWorldAreaCode, useDeleteWorldAreaCode,
    useSeasons, useCreateSeason, useDeleteSeason,
    usePassengerThresholds, useUpsertPassengerThreshold,
    NamedItem, MealPlanCode, DestinationCode, WorldAreaCode, SeasonDefinition,
} from '@/lib/api/inventory';

// ── Tab config ────────────────────────────────────────────────────────────────
const TABS = [
    { id: 'vendor-categories',  label: 'Vendor Categories' },
    { id: 'room-types',         label: 'Room Types' },
    { id: 'vehicle-types',      label: 'Vehicle Types' },
    { id: 'meal-plan-codes',    label: 'Meal Plan Codes' },
    { id: 'destination-codes',  label: 'Destination Codes' },
    { id: 'world-area-codes',   label: 'World Area Codes' },
    { id: 'permit-types',       label: 'Permit Types' },
    { id: 'season-definitions', label: 'Season Definitions' },
    { id: 'passenger-types',    label: 'Passenger Types' },
    { id: 'product-types',      label: 'Product Types' },
] as const;

type TabId = typeof TABS[number]['id'];

// ── Simple draggable list ─────────────────────────────────────────────────────
function SimpleList({
    title, items, isLoading, onCreate, onDelete,
}: {
    title: string;
    items: NamedItem[];
    isLoading: boolean;
    onCreate: (name: string) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
}) {
    const [newName, setNewName] = useState('');
    const [pending, setPending] = useState(false);

    const handleAdd = async () => {
        if (!newName.trim()) return;
        setPending(true);
        try { await onCreate(newName.trim()); setNewName(''); }
        catch (e: any) { toast.error(e?.response?.data?.message ?? 'Failed to add'); }
        finally { setPending(false); }
    };

    return (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
            </div>
            {isLoading ? (
                <div className="flex justify-center py-10">
                    <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
                </div>
            ) : (
                <div>
                    {items.map((item) => (
                        <div
                            key={item.id}
                            className="flex items-center gap-3 px-5 py-3.5 border-b border-slate-100 hover:bg-slate-50/50 group transition-colors"
                        >
                            <GripVertical className="w-4 h-4 text-slate-300 shrink-0 cursor-grab" />
                            <span className="flex-1 text-sm text-slate-700">{item.name}</span>
                            <button
                                onClick={() => onDelete(item.id).catch(() => toast.error('Failed'))}
                                className="w-6 h-6 flex items-center justify-center text-red-400 hover:text-red-500 transition-colors rounded cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    ))}
                    {items.length === 0 && (
                        <p className="text-center py-8 text-sm text-slate-400">No items yet</p>
                    )}
                    <div className="flex gap-2 px-3 py-3 bg-slate-50/50">
                        <Input
                            placeholder="New item..."
                            value={newName}
                            onChange={e => setNewName(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && handleAdd()}
                            className="flex-1 h-9 text-sm bg-white border-slate-200"
                        />
                        <Button
                            size="sm"
                            onClick={handleAdd}
                            disabled={pending || !newName.trim()}
                            className="h-9 px-4 bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium"
                        >
                            {pending ? <Loader2 className="w-3 h-3 animate-spin" /> : '+ Add'}
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}

// ── Meal Plan Codes ───────────────────────────────────────────────────────────
function MealPlanTab() {
    const { data: items = [], isLoading } = useMealPlans();
    const create = useCreateMealPlan();
    const remove = useDeleteMealPlan();
    const [code, setCode] = useState('');
    const [name, setName] = useState('');

    const handleAdd = async () => {
        if (!code.trim() || !name.trim()) return;
        try {
            await create.mutateAsync({ code: code.toUpperCase(), name });
            setCode(''); setName('');
            toast.success('Added');
        } catch (e: any) { toast.error(e?.response?.data?.message ?? 'Failed'); }
    };

    return (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-800">🍽️ Meal Plan Codes</h2>
            </div>
            {isLoading ? (
                <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
            ) : (
                <div>
                    <div className="grid grid-cols-[100px_1fr_120px_40px] gap-4 px-5 py-2 border-b border-slate-100 bg-slate-50/50">
                        {['CODE', 'NAME', 'STATUS', ''].map(h => (
                            <span key={h} className="text-[10px] font-semibold tracking-widest text-slate-400 uppercase">{h}</span>
                        ))}
                    </div>
                    {(items as MealPlanCode[]).map(item => (
                        <div key={item.id} className="grid grid-cols-[100px_1fr_120px_40px] gap-4 items-center px-5 py-3 border-b border-slate-100 hover:bg-slate-50/50 group">
                            <span className="text-xs font-mono font-semibold bg-slate-100 text-slate-600 px-2 py-1 rounded w-fit">{item.code}</span>
                            <span className="text-sm text-slate-700">{item.name}</span>
                            <span className="inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded-full font-medium bg-emerald-50 text-emerald-600 border border-emerald-200 w-fit">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Active
                            </span>
                            <button
                                onClick={() => remove.mutate(item.id)}
                                className="w-6 h-6 flex items-center justify-center text-red-400 hover:text-red-500 transition-colors rounded cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    ))}
                    <div className="flex gap-2 px-3 py-3 bg-slate-50/50">
                        <Input placeholder="CODE" value={code} onChange={e => setCode(e.target.value.toUpperCase())}
                            className="w-24 h-9 text-sm font-mono bg-white border-slate-200" maxLength={10}
                            onKeyDown={e => e.key === 'Enter' && handleAdd()} />
                        <Input placeholder="Name (e.g. Bed & Breakfast)" value={name} onChange={e => setName(e.target.value)}
                            className="flex-1 h-9 text-sm bg-white border-slate-200"
                            onKeyDown={e => e.key === 'Enter' && handleAdd()} />
                        <Button size="sm" onClick={handleAdd} disabled={!code || !name}
                            className="h-9 px-4 bg-slate-800 hover:bg-slate-700 text-white text-xs">+ Add</Button>
                    </div>
                </div>
            )}
        </div>
    );
}

// ── Destination Codes ─────────────────────────────────────────────────────────
function DestinationCodesTab() {
    const { data: items = [], isLoading } = useDestinationCodes();
    const create = useCreateDestinationCode();
    const remove = useDeleteDestinationCode();
    const [code, setCode] = useState('');
    const [name, setName] = useState('');
    const [type, setType] = useState<'airport' | 'city'>('airport');

    const handleAdd = async () => {
        if (!code.trim() || !name.trim()) return;
        try {
            await create.mutateAsync({ code: code.toUpperCase(), name, type });
            setCode(''); setName('');
            toast.success('Added');
        } catch (e: any) { toast.error(e?.response?.data?.message ?? 'Failed'); }
    };

    return (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-800">🌍 Destination Codes</h2>
            </div>
            {isLoading ? (
                <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
            ) : (
                <div>
                    <div className="grid grid-cols-[80px_1fr_80px_40px] gap-4 px-5 py-2 border-b border-slate-100 bg-slate-50/50">
                        {['CODE', 'NAME', 'TYPE', ''].map(h => (
                            <span key={h} className="text-[10px] font-semibold tracking-widest text-slate-400 uppercase">{h}</span>
                        ))}
                    </div>
                    {(items as DestinationCode[]).map(item => (
                        <div key={item.id} className="grid grid-cols-[80px_1fr_80px_40px] gap-4 items-center px-5 py-3 border-b border-slate-100 hover:bg-slate-50/50 group">
                            <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded w-fit">{item.code}</span>
                            <span className="text-sm text-slate-700">{item.name}</span>
                            <span className="text-xs text-slate-400 capitalize">{item.type ?? '—'}</span>
                            <button
                                onClick={() => remove.mutate(item.id)}
                                className="w-6 h-6 flex items-center justify-center text-red-400 hover:text-red-500 transition-colors rounded cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    ))}
                    <div className="flex gap-2 px-3 py-3 bg-slate-50/50 flex-wrap">
                        <Input placeholder="CODE" value={code} onChange={e => setCode(e.target.value.toUpperCase())}
                            className="w-20 h-9 text-sm font-mono bg-white border-slate-200" maxLength={10} />
                        <Input placeholder="City or Airport name" value={name} onChange={e => setName(e.target.value)}
                            className="flex-1 min-w-[140px] h-9 text-sm bg-white border-slate-200"
                            onKeyDown={e => e.key === 'Enter' && handleAdd()} />
                        <select value={type} onChange={e => setType(e.target.value as any)}
                            className="h-9 px-2 text-xs border border-slate-200 rounded-md bg-white text-slate-600">
                            <option value="airport">Airport</option>
                            <option value="city">City</option>
                        </select>
                        <Button size="sm" onClick={handleAdd} disabled={!code || !name}
                            className="h-9 px-4 bg-slate-800 hover:bg-slate-700 text-white text-xs">+ Add</Button>
                    </div>
                </div>
            )}
        </div>
    );
}

// ── World Area Codes ──────────────────────────────────────────────────────────
function WorldAreaCodesTab() {
    const { data: items = [], isLoading } = useWorldAreaCodes();
    const create = useCreateWorldAreaCode();
    const remove = useDeleteWorldAreaCode();
    const [code, setCode] = useState('');
    const [name, setName] = useState('');

    const handleAdd = async () => {
        if (!code || !name) return;
        try {
            await create.mutateAsync({ code: code.toUpperCase(), name });
            setCode(''); setName('');
            toast.success('Added');
        } catch (e: any) { toast.error(e?.response?.data?.message ?? 'Failed'); }
    };

    return (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-800">🌐 World Area Codes</h2>
            </div>
            {isLoading ? (
                <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
            ) : (
                <div>
                    <div className="grid grid-cols-[80px_1fr_40px] gap-4 px-5 py-2 border-b border-slate-100 bg-slate-50/50">
                        {['CODE', 'NAME', ''].map(h => (
                            <span key={h} className="text-[10px] font-semibold tracking-widest text-slate-400 uppercase">{h}</span>
                        ))}
                    </div>
                    {(items as WorldAreaCode[]).map(item => (
                        <div key={item.id} className="grid grid-cols-[80px_1fr_40px] gap-4 items-center px-5 py-3 border-b border-slate-100 hover:bg-slate-50/50 group">
                            <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded w-fit">{item.code}</span>
                            <span className="text-sm text-slate-700">{item.name}</span>
                            <button
                                onClick={() => remove.mutate(item.id)}
                                className="w-6 h-6 flex items-center justify-center text-red-400 hover:text-red-500 transition-colors rounded cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    ))}
                    <div className="flex gap-2 px-3 py-3 bg-slate-50/50">
                        <Input placeholder="CODE" value={code} onChange={e => setCode(e.target.value.toUpperCase())}
                            className="w-20 h-9 text-sm font-mono bg-white border-slate-200" maxLength={10} />
                        <Input placeholder="Area name" value={name} onChange={e => setName(e.target.value)}
                            className="flex-1 h-9 text-sm bg-white border-slate-200"
                            onKeyDown={e => e.key === 'Enter' && handleAdd()} />
                        <Button size="sm" onClick={handleAdd} disabled={!code || !name}
                            className="h-9 px-4 bg-slate-800 hover:bg-slate-700 text-white text-xs">+ Add</Button>
                    </div>
                </div>
            )}
        </div>
    );
}

// ── Season Definitions ────────────────────────────────────────────────────────
function SeasonTab() {
    const { data: items = [], isLoading } = useSeasons();
    const create = useCreateSeason();
    const remove = useDeleteSeason();
    const [sName, setSName] = useState('');
    const [months, setMonths] = useState('');
    const [mult, setMult] = useState('1.00');

    const handleAdd = async () => {
        if (!sName.trim()) return;
        try {
            await create.mutateAsync({ name: sName, months: months || null, rateMultiplier: Number(mult) });
            setSName(''); setMonths(''); setMult('1.00');
            toast.success('Added');
        } catch (e: any) { toast.error(e?.response?.data?.message ?? 'Failed'); }
    };

    const multColor = (m: number) =>
        m > 1.1  ? 'bg-amber-50 text-amber-700 border border-amber-200'  :
        m < 1.0  ? 'bg-blue-50 text-blue-600 border border-blue-200'     :
                   'bg-slate-100 text-slate-600 border border-slate-200';

    return (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-800">🌿 Season Definitions</h2>
            </div>
            {isLoading ? (
                <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>
            ) : (
                <div>
                    <div className="grid grid-cols-[1fr_1fr_160px_40px] gap-4 px-5 py-2 border-b border-slate-100 bg-slate-50/50">
                        {['SEASON', 'MONTHS', 'RATE MULTIPLIER', ''].map(h => (
                            <span key={h} className="text-[10px] font-semibold tracking-widest text-slate-400 uppercase">{h}</span>
                        ))}
                    </div>
                    {(items as SeasonDefinition[]).map(item => (
                        <div key={item.id} className="grid grid-cols-[1fr_1fr_160px_40px] gap-4 items-center px-5 py-3.5 border-b border-slate-100 hover:bg-slate-50/50 group">
                            <span className="text-sm font-semibold text-slate-800">{item.name}</span>
                            <span className="text-sm text-slate-500">{item.months ?? 'All other'}</span>
                            <span className={cn(
                                'inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-semibold w-fit',
                                multColor(Number(item.rateMultiplier)),
                            )}>
                                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
                                {Number(item.rateMultiplier).toFixed(2)}×
                            </span>
                            <button
                                onClick={() => remove.mutate(item.id)}
                                className="w-6 h-6 flex items-center justify-center text-red-400 hover:text-red-500 transition-colors rounded cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    ))}
                    <div className="flex gap-2 px-3 py-3 bg-slate-50/50 flex-wrap">
                        <Input placeholder="Season name" value={sName} onChange={e => setSName(e.target.value)}
                            className="flex-1 min-w-[130px] h-9 text-sm bg-white border-slate-200" />
                        <Input placeholder="Months (e.g. Ashwin–Mangsir)" value={months} onChange={e => setMonths(e.target.value)}
                            className="flex-1 min-w-[160px] h-9 text-sm bg-white border-slate-200" />
                        <Input placeholder="1.00" type="number" step="0.05" value={mult} onChange={e => setMult(e.target.value)}
                            className="w-20 h-9 text-sm bg-white border-slate-200" />
                        <Button size="sm" onClick={handleAdd} disabled={!sName}
                            className="h-9 px-4 bg-slate-800 hover:bg-slate-700 text-white text-xs">+ Add</Button>
                    </div>
                </div>
            )}
        </div>
    );
}

// ── Passenger Types ───────────────────────────────────────────────────────────
function PassengerTypesTab() {
    const { data: thresholds = [] } = usePassengerThresholds();
    const upsert = useUpsertPassengerThreshold();

    const [fitMin,  setFitMin]  = useState(1);
    const [fitMax,  setFitMax]  = useState(5);
    const [gitMin,  setGitMin]  = useState(6);
    const [fitDesc, setFitDesc] = useState('');
    const [gitDesc, setGitDesc] = useState('');

    // Sync once when server data arrives — fixes stale closure on second save
    const [synced, setSynced] = useState(false);
    useEffect(() => {
        if (!thresholds.length || synced) return;
        const fit = thresholds.find(t => t.category === 'FIT');
        const git = thresholds.find(t => t.category === 'GIT');
        if (fit) { setFitMin(fit.minPax); setFitMax(fit.maxPax ?? 5); setFitDesc(fit.description ?? ''); }
        if (git) { setGitMin(git.minPax); setGitDesc(git.description ?? ''); }
        setSynced(true);
    }, [thresholds, synced]);

    const handleSave = async () => {
        try {
            await upsert.mutateAsync({ category: 'FIT', minPax: fitMin, maxPax: fitMax, description: fitDesc });
            await upsert.mutateAsync({ category: 'GIT', minPax: gitMin, maxPax: undefined, description: gitDesc || undefined });
            toast.success('Saved');
        } catch { toast.error('Failed to save'); }
    };

    return (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-800">👥 Passenger Type Thresholds</h2>
                <Button size="sm" onClick={handleSave} disabled={upsert.isPending}
                    className="h-8 px-4 bg-slate-800 hover:bg-slate-700 text-white text-xs">
                    {upsert.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Save'}
                </Button>
            </div>
            <div className="p-5 space-y-4">
                {[
                    { cat: 'FIT', label: 'FIT — Foreign Independent Traveller', min: fitMin, setMin: setFitMin, max: fitMax, setMax: setFitMax, desc: fitDesc, setDesc: setFitDesc, hasMax: true },
                    { cat: 'GIT', label: 'GIT — Group Inclusive Tour',           min: gitMin, setMin: setGitMin, max: null,   setMax: null as any, desc: gitDesc, setDesc: setGitDesc, hasMax: false },
                ].map(({ label, min, setMin, max, setMax, desc, setDesc, hasMax }) => (
                    <div key={label} className="p-4 rounded-lg border border-slate-100 bg-slate-50/50">
                        <p className="text-sm font-semibold text-slate-700 mb-3">{label}</p>
                        <div className="flex items-end gap-3 flex-wrap">
                            <div>
                                <p className="text-[10px] text-slate-400 uppercase tracking-wider mb-1">Min Pax</p>
                                <Input type="number" value={min} onChange={e => setMin(Number(e.target.value))}
                                    className="w-20 h-8 text-sm bg-white border-slate-200" />
                            </div>
                            {hasMax && (
                                <>
                                    <span className="text-slate-400 pb-1">–</span>
                                    <div>
                                        <p className="text-[10px] text-slate-400 uppercase tracking-wider mb-1">Max Pax</p>
                                        <Input type="number" value={max ?? ''} onChange={e => setMax(Number(e.target.value))}
                                            className="w-20 h-8 text-sm bg-white border-slate-200" />
                                    </div>
                                </>
                            )}
                            {!hasMax && <span className="text-slate-400 text-sm pb-1">and above</span>}
                            <div className="flex-1 min-w-[180px]">
                                <p className="text-[10px] text-slate-400 uppercase tracking-wider mb-1">Description</p>
                                <Input value={desc} onChange={e => setDesc(e.target.value)}
                                    placeholder="e.g. 1–5 passengers"
                                    className="h-8 text-sm bg-white border-slate-200" />
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function InventorySetupPage() {
    const [activeTab, setActiveTab] = useState<TabId>('vendor-categories');

    // All hooks called unconditionally at top level
    const vendorCats   = useVendorCategories();
    const createVC     = useCreateVendorCategory();
    const deleteVC     = useDeleteVendorCategory();

    const roomTypes    = useRoomTypes();
    const createRT     = useCreateRoomType();
    const deleteRT     = useDeleteRoomType();

    const vehicleTypes = useVehicleTypes();
    const createVT     = useCreateVehicleType();
    const deleteVT     = useDeleteVehicleType();

    const permitTypes  = usePermitTypes();
    const createPT     = useCreatePermitType();
    const deletePT     = useDeletePermitType();

    const productTypes = useProductTypes();
    const createProd   = useCreateProductType();
    const deleteProd   = useDeleteProductType();

    const renderTab = () => {
        switch (activeTab) {
            case 'vendor-categories':
                return <SimpleList title="Vendor Categories" items={vendorCats.data ?? []} isLoading={vendorCats.isLoading}
                    onCreate={async n => { await createVC.mutateAsync(n); toast.success('Added'); }}
                    onDelete={async id => { await deleteVC.mutateAsync(id); toast.success('Deleted'); }} />;
            case 'room-types':
                return <SimpleList title="Room Types" items={roomTypes.data ?? []} isLoading={roomTypes.isLoading}
                    onCreate={async n => { await createRT.mutateAsync(n); toast.success('Added'); }}
                    onDelete={async id => { await deleteRT.mutateAsync(id); toast.success('Deleted'); }} />;
            case 'vehicle-types':
                return <SimpleList title="Vehicle Types" items={vehicleTypes.data ?? []} isLoading={vehicleTypes.isLoading}
                    onCreate={async n => { await createVT.mutateAsync(n); toast.success('Added'); }}
                    onDelete={async id => { await deleteVT.mutateAsync(id); toast.success('Deleted'); }} />;
            case 'permit-types':
                return <SimpleList title="Permit Types" items={permitTypes.data ?? []} isLoading={permitTypes.isLoading}
                    onCreate={async n => { await createPT.mutateAsync(n); toast.success('Added'); }}
                    onDelete={async id => { await deletePT.mutateAsync(id); toast.success('Deleted'); }} />;
            case 'product-types':
                return <SimpleList title="Product Types" items={productTypes.data ?? []} isLoading={productTypes.isLoading}
                    onCreate={async n => { await createProd.mutateAsync(n); toast.success('Added'); }}
                    onDelete={async id => { await deleteProd.mutateAsync(id); toast.success('Deleted'); }} />;
            case 'meal-plan-codes':    return <MealPlanTab />;
            case 'destination-codes':  return <DestinationCodesTab />;
            case 'world-area-codes':   return <WorldAreaCodesTab />;
            case 'season-definitions': return <SeasonTab />;
            case 'passenger-types':    return <PassengerTypesTab />;
        }
    };

    return (
        <div className="min-h-screen bg-[#f5f5f0]">
            <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">

                {/* Header */}
                <div className="flex items-start justify-between mb-6">
                    <div>
                        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Inventory & Vendor Setup</h1>
                        <p className="text-sm text-slate-500 mt-1">Section 2.6 · Master lists for all modules</p>
                    </div>
                    <Button className="bg-slate-900 hover:bg-slate-800 text-white font-semibold px-5">Save All</Button>
                </div>

                {/* Alert */}
                <div className="flex items-center gap-3 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 mb-6">
                    <span className="text-base shrink-0">🚀</span>
                    <p className="text-sm text-blue-700">
                        These master lists are referenced in M1, M3, M4. Changes reflect system-wide.
                    </p>
                </div>

                {/* Tabs — horizontal scroll on mobile */}
                <div className="flex gap-2 mb-5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
                    {TABS.map(tab => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={cn(
                                'px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap border transition-colors shrink-0',
                                activeTab === tab.id
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400',
                            )}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {renderTab()}
            </div>
        </div>
    );
}