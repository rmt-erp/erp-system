'use client';

import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { Loader2, X, HelpCircle, ChevronDown, GripVertical, Info } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragEndEvent,
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
    useVendorCategories, useCreateVendorCategory, useDeleteVendorCategory,
    useRoomTypes, useCreateRoomType, useDeleteRoomType, useUpdateRoomType,
    useVehicleTypes, useCreateVehicleType, useDeleteVehicleType, useUpdateVehicleType,
    usePermitTypes, useCreatePermitType, useDeletePermitType, useUpdatePermitType,
    useProductTypes, useCreateProductType, useDeleteProductType, useUpdateProductType,
    useMealPlans, useCreateMealPlan, useDeleteMealPlan,
    useDestinationCodes, useCreateDestinationCode, useDeleteDestinationCode,
    useWorldAreaCodes, useCreateWorldAreaCode, useDeleteWorldAreaCode, useUpdateWorldAreaCode,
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
    { id: 'permit-types',       label: 'Permit Types' },
    { id: 'season-definitions', label: 'Season Definitions' },
    { id: 'product-types',      label: 'Product Types' },
    { id: 'world-area-codes',   label: 'World Areas' },
    { id: 'fit-git-threshold',  label: 'FIT/GIT Threshold' },
] as const;

type TabId = typeof TABS[number]['id'];

// ── Vendor Categories — icon map ──────────────────────────────────────────────
const CATEGORY_ICON_MAP: Record<string, string> = {
    hotel: '🏨', lodge: '🏨', resort: '🏨',
    transport: '🚌', transfer: '🚌', bus: '🚌',
    airline: '✈️', air: '✈️', flight: '✈️',
    guide: '🧭', staff: '🧭', trekking: '🧭',
    dmc: '🌐', receptive: '🌐',
    activity: '🎯', adventure: '🎯',
    permit: '📋',
    cruise: '🚢', boat: '🚢',
    train: '🚂', rail: '🚂',
    food: '🍽️', catering: '🍽️', restaurant: '🍽️',
    car: '🚗', vehicle: '🚗',
};
const DEFAULT_ICON = '📦';

function getCategoryIcon(name: string): string {
    const lower = name.toLowerCase();
    for (const [key, icon] of Object.entries(CATEGORY_ICON_MAP)) {
        if (lower.includes(key)) return icon;
    }
    return DEFAULT_ICON;
}

// ── Sortable row for DnD lists ────────────────────────────────────────────────
function SortableRow({
    item,
    onDelete,
    isLast,
}: {
    item: NamedItem;
    onDelete: (id: string) => void;
    isLast: boolean;
}) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: item.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 10 : undefined,
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            className={cn(
                'flex items-center justify-between px-4 py-3 bg-white select-none',
                !isLast && 'border-b border-slate-100',
                isDragging && 'shadow-md rounded-lg opacity-90 ring-1 ring-slate-200',
            )}
        >
            <div className="flex items-center gap-3 flex-1 min-w-0">
                <button
                    {...attributes}
                    {...listeners}
                    className="text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing transition-colors shrink-0 touch-none"
                    tabIndex={-1}
                >
                    <GripVertical className="w-4 h-4" />
                </button>
                <span className="text-sm text-slate-700 truncate">{item.name}</span>
            </div>
            <button
                onClick={() => onDelete(item.id)}
                className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors shrink-0 ml-2"
            >
                <X className="w-3.5 h-3.5" />
            </button>
        </div>
    );
}

// ── Draggable Simple List ─────────────────────────────────────────────────────
function DraggableSimpleList({
    title,
    description,
    items,
    isLoading,
    onCreate,
    onDelete,
    onReorder,
}: {
    title: string;
    description?: string;
    items: NamedItem[];
    isLoading: boolean;
    onCreate: (name: string) => Promise<void>;
    onDelete: (id: string) => Promise<void>;
    onReorder: (ids: string[]) => Promise<void>;
}) {
    const [newName, setNewName] = useState('');
    const [pending, setPending] = useState(false);
    const [localItems, setLocalItems] = useState<NamedItem[]>([]);
    const [reordering, setReordering] = useState(false);

    // Sync local items when server data changes
    useEffect(() => {
        setLocalItems(items);
    }, [items]);

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    const handleDragEnd = async (event: DragEndEvent) => {
        const { active, over } = event;
        if (!over || active.id === over.id) return;

        const oldIndex = localItems.findIndex(i => i.id === active.id);
        const newIndex = localItems.findIndex(i => i.id === over.id);
        const reordered = arrayMove(localItems, oldIndex, newIndex);

        setLocalItems(reordered);
        setReordering(true);
        try {
            await onReorder(reordered.map(i => i.id));
        } catch {
            setLocalItems(items); // rollback
            toast.error('Failed to save order');
        } finally {
            setReordering(false);
        }
    };

    const handleAdd = async () => {
        if (!newName.trim()) return;
        setPending(true);
        try {
            await onCreate(newName.trim());
            setNewName('');
        } catch (e: any) {
            toast.error(e?.response?.data?.message ?? 'Failed to add');
        } finally {
            setPending(false);
        }
    };

    return (
        <div className="flex flex-col">
            {description && <p className="text-sm text-slate-500 mb-6">{description}</p>}

            <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
                {/* Header */}
                <div className="grid grid-cols-[24px_1fr_44px] gap-3 px-4 py-2.5 border-b border-slate-200">
                    <span />
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        🏷️ {title}
                    </span>
                    <span />
                </div>

                {/* Add new row */}
                <div className="flex items-center gap-2 px-4 py-3 bg-white border-b border-slate-200">
                    <div className="w-6 shrink-0" />
                    <Input
                        placeholder={`${title} name`}
                        value={newName}
                        onChange={e => setNewName(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleAdd()}
                        className="flex-1 h-9 text-sm border-slate-200 bg-slate-50 focus:bg-white"
                    />
                    <Button
                        size="sm"
                        onClick={handleAdd}
                        disabled={pending || !newName.trim()}
                        className="h-9 px-5 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md"
                    >
                        {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '+ Add'}
                    </Button>
                </div>

                {isLoading ? (
                    <div className="flex justify-center py-10 bg-white">
                        <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
                    </div>
                ) : localItems.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-10 bg-white gap-2">
                        <span className="text-2xl">🏷️</span>
                        <p className="text-sm text-slate-400">
                            No {title.toLowerCase()} defined yet. Use the form above to add one.
                        </p>
                    </div>
                ) : (
                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleDragEnd}
                    >
                        <SortableContext
                            items={localItems.map(i => i.id)}
                            strategy={verticalListSortingStrategy}
                        >
                            {localItems.map((item, i) => (
                                <SortableRow
                                    key={item.id}
                                    item={item}
                                    isLast={i === localItems.length - 1}
                                    onDelete={id =>
                                        onDelete(id).catch(() => toast.error('Failed to delete'))
                                    }
                                />
                            ))}
                        </SortableContext>
                    </DndContext>
                )}
            </div>

            {reordering && (
                <p className="text-xs text-slate-400 flex items-center gap-1 mb-2">
                    <Loader2 className="w-3 h-3 animate-spin" /> Saving order…
                </p>
            )}

            <div className="flex justify-end pt-2">
                <Button className="h-10 px-7 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md">
                    Save Changes
                </Button>
            </div>
        </div>
    );
}

// ── Vendor Categories Tab ─────────────────────────────────────────────────────
function VendorCategoriesTab() {
    const { data: items = [], isLoading } = useVendorCategories();
    const create = useCreateVendorCategory();
    const remove = useDeleteVendorCategory();
    const [newName, setNewName] = useState('');
    const [pending, setPending] = useState(false);

    const handleAdd = async () => {
        if (!newName.trim()) return;
        setPending(true);
        try {
            await create.mutateAsync(newName.trim());
            setNewName('');
            toast.success('Category added');
        } catch (e: any) {
            toast.error(e?.response?.data?.message ?? 'Failed to add');
        } finally {
            setPending(false);
        }
    };

    return (
        <div className="flex flex-col">
            <p className="text-sm text-slate-500 mb-5">
                Categorise your suppliers — hotels, guides, transport, and more.
            </p>

            <div className="flex items-center justify-between mb-4">
                <span className="text-sm text-slate-500">Vendor categories</span>
                <span className="text-sm font-medium text-slate-800">
                    {items.length} {items.length === 1 ? 'category' : 'categories'} configured
                </span>
            </div>

            {isLoading ? (
                <div className="flex justify-center py-10">
                    <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
                </div>
            ) : items.length === 0 ? (
                <div className="flex flex-col items-center py-10 gap-2">
                    <span className="text-2xl">🏷️</span>
                    <p className="text-sm text-slate-400">No vendor categories yet. Add one below.</p>
                </div>
            ) : (
                <div className="grid grid-cols-2 gap-3 mb-4">
                    {items.map(item => (
                        <div
                            key={item.id}
                            className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center gap-3 relative group"
                        >
                            <div className="w-11 h-11 rounded-[10px] bg-slate-50 border border-slate-100 flex items-center justify-center text-xl shrink-0">
                                {getCategoryIcon(item.name)}
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-slate-800 truncate">{item.name}</p>
                            </div>
                            <button
                                onClick={() =>
                                    remove.mutateAsync(item.id).catch(() => toast.error('Failed to delete'))
                                }
                                className="absolute top-2.5 right-2.5 w-6 h-6 flex items-center justify-center rounded-md bg-red-50 text-red-400 hover:bg-red-100 hover:text-red-600 transition-colors opacity-0 group-hover:opacity-100"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            <div className="border border-dashed border-slate-300 rounded-xl p-4 bg-slate-50">
                <p className="text-sm font-medium text-slate-600 mb-3">+ Add Category</p>
                <div className="flex gap-2">
                    <Input
                        placeholder="Category label (e.g. Rafting Operator)"
                        value={newName}
                        onChange={e => setNewName(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleAdd()}
                        className="flex-1 h-9 text-sm border-slate-200 bg-white"
                    />
                    <Button
                        size="sm"
                        onClick={handleAdd}
                        disabled={pending || !newName.trim()}
                        className="h-9 px-5 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium"
                    >
                        {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '+ Add'}
                    </Button>
                </div>
            </div>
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
        <div className="flex flex-col">
            <p className="text-sm text-slate-500 mb-6">
                Define meal plan codes used in accommodation packages and itinerary pricing.
            </p>

            <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
                <div className="grid grid-cols-[100px_1fr_120px_44px] gap-4 px-4 py-2.5 border-b border-slate-200">
                    {['Code', 'Name', 'Status', ''].map(h => (
                        <span key={h} className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</span>
                    ))}
                </div>

                <div className="grid grid-cols-[100px_1fr_120px_44px] gap-4 items-center px-4 py-3 bg-white border-b border-slate-200">
                    <Input placeholder="CODE" value={code} onChange={e => setCode(e.target.value.toUpperCase())}
                        maxLength={10} className="h-9 text-sm font-mono border-slate-200 bg-slate-50"
                        onKeyDown={e => e.key === 'Enter' && handleAdd()} />
                    <Input placeholder="e.g. Bed & Breakfast" value={name} onChange={e => setName(e.target.value)}
                        className="h-9 text-sm border-slate-200 bg-slate-50"
                        onKeyDown={e => e.key === 'Enter' && handleAdd()} />
                    <div />
                    <Button size="sm" onClick={handleAdd} disabled={!code || !name}
                        className="h-9 w-full bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs px-0">
                        + Add
                    </Button>
                </div>

                {isLoading ? (
                    <div className="flex justify-center py-10 bg-white">
                        <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
                    </div>
                ) : (items as MealPlanCode[]).length === 0 ? (
                    <div className="flex flex-col items-center py-10 bg-white gap-2">
                        <span className="text-2xl">🍽️</span>
                        <p className="text-sm text-slate-400">No meal plans defined yet.</p>
                    </div>
                ) : (items as MealPlanCode[]).map((item, i, arr) => (
                    <div key={item.id} className={cn(
                        'grid grid-cols-[100px_1fr_120px_44px] gap-4 items-center px-4 py-3 bg-white',
                        i < arr.length - 1 && 'border-b border-slate-100',
                    )}>
                        <span className="text-xs font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-1 rounded w-fit">
                            {item.code}
                        </span>
                        <span className="text-sm text-slate-700">{item.name}</span>
                        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Active
                        </span>
                        <button onClick={() => remove.mutate(item.id)}
                            className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors">
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                ))}
            </div>

            <div className="flex justify-end pt-2">
                <Button className="h-10 px-7 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md">
                    Save Changes
                </Button>
            </div>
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

    return (
        <div className="flex flex-col">
            <p className="text-sm text-slate-500 mb-6">
                Manage seasonal rate multipliers used throughout all bookings.
            </p>

            <div className="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden mb-4">
                <div className="grid grid-cols-[1fr_1fr_180px_44px] gap-4 px-4 py-2.5 border-b border-slate-200">
                    <div className="flex items-center gap-1.5">
                        <span className="text-base leading-none">🌿</span>
                        <span className="text-xs font-semibold text-slate-700 tracking-wide">Season name</span>
                    </div>
                    <span className="text-xs font-semibold text-slate-700 tracking-wide">Months</span>
                    <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-700 tracking-wide">Rate Multiplier</span>
                        <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                    <span />
                </div>

                <div className="grid grid-cols-[1fr_1fr_180px_44px] gap-4 items-center px-4 py-3 bg-white border-b border-slate-200">
                    <Input placeholder="Season name" value={sName} onChange={e => setSName(e.target.value)}
                        className="h-9 text-sm border-slate-200 bg-slate-50" />
                    <Input placeholder="e.g. Ashwin-Mangsir" value={months} onChange={e => setMonths(e.target.value)}
                        className="h-9 text-sm border-slate-200 bg-slate-50" />
                    <div className="flex items-center gap-1.5">
                        <Input type="number" step="0.05" value={mult} onChange={e => setMult(e.target.value)}
                            className="h-9 text-sm border-slate-200 bg-slate-50 flex-1" />
                        <button className="w-7 h-9 flex items-center justify-center border border-slate-200 rounded-md bg-white text-slate-500 hover:bg-slate-50 text-lg leading-none">
                            +
                        </button>
                    </div>
                    <Button size="sm" onClick={handleAdd} disabled={!sName}
                        className="h-9 w-full bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-xs px-0">
                        + Add
                    </Button>
                </div>

                {isLoading ? (
                    <div className="flex justify-center py-10 bg-white">
                        <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
                    </div>
                ) : (items as SeasonDefinition[]).length === 0 ? (
                    <div className="flex flex-col items-center py-10 bg-white gap-2">
                        <span className="text-2xl">🌿</span>
                        <p className="text-sm text-slate-400">No seasons defined yet.</p>
                    </div>
                ) : (items as SeasonDefinition[]).map((item, i, arr) => (
                    <div key={item.id} className={cn(
                        'grid grid-cols-[1fr_1fr_180px_44px] gap-4 items-center px-4 py-3 bg-white',
                        i < arr.length - 1 && 'border-b border-slate-100',
                    )}>
                        <span className="text-sm font-semibold text-slate-800">{item.name}</span>
                        <span className="text-sm text-slate-500">{item.months ?? 'All other'}</span>
                        <span className={cn(
                            'text-sm font-semibold tabular-nums',
                            Number(item.rateMultiplier) > 1.1 ? 'text-amber-600' :
                            Number(item.rateMultiplier) < 1.0 ? 'text-blue-600' : 'text-slate-700',
                        )}>
                            {Number(item.rateMultiplier).toFixed(2)}
                        </span>
                        <button onClick={() => remove.mutate(item.id)}
                            className="w-7 h-7 flex items-center justify-center text-slate-300 hover:text-red-400 hover:bg-red-50 rounded transition-colors">
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                ))}
            </div>

            <div className="flex justify-end pt-2">
                <Button className="h-10 px-7 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md">
                    Save Changes
                </Button>
            </div>
        </div>
    );
}

// ── FIT / GIT Threshold ───────────────────────────────────────────────────────
function FitGitTab() {
    const { data: thresholds = [] } = usePassengerThresholds();
    const upsert = useUpsertPassengerThreshold();

    const [fitMax, setFitMax] = useState(5);
    const [gitMin, setGitMin] = useState(6);
    const [synced, setSynced] = useState(false);

    useEffect(() => {
        if (!thresholds.length || synced) return;
        const fit = thresholds.find(t => t.category === 'FIT');
        const git = thresholds.find(t => t.category === 'GIT');
        if (fit?.maxPax) setFitMax(fit.maxPax);
        if (git?.minPax) setGitMin(git.minPax);
        setSynced(true);
    }, [thresholds, synced]);

    // keep gitMin always in sync with fitMax + 1
    const handleFitMaxChange = (val: number) => {
        setFitMax(val);
        setGitMin(val + 1);
    };

    const handleSave = async () => {
        try {
            await upsert.mutateAsync({ category: 'FIT', minPax: 1, maxPax: fitMax, description: `1–${fitMax} passengers` });
            await upsert.mutateAsync({ category: 'GIT', minPax: gitMin, maxPax: undefined, description: `${gitMin}+ passengers` });
            toast.success('Thresholds saved');
        } catch { toast.error('Failed to save'); }
    };

    // Derived rate tiers
    const fitSmallMax = Math.max(1, Math.floor(fitMax / 2));
    const fitLargeMin = fitSmallMax + 1;
    const gitSmallMax = gitMin + Math.floor((fitMax * 2));
    const gitLargeMin = gitSmallMax + 1;

    return (
        <div className="flex flex-col">
            {/* Info banner */}
            <div className="flex items-start gap-3 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 mb-6">
                <Info className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
                <p className="text-sm text-blue-700">
                    FIT (Free Independent Traveler) rates apply for smaller groups. GIT (Group Inclusive Tour) rates apply for larger groups. Adjust the boundary below.
                </p>
            </div>

            {/* Inputs */}
            <div className="grid grid-cols-2 gap-6 mb-6">
                <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-2">
                        FIT MAX GROUP SIZE
                    </label>
                    <Input
                        type="number"
                        min={1}
                        value={fitMax}
                        onChange={e => handleFitMaxChange(Number(e.target.value))}
                        className="h-12 text-base border-slate-200 bg-white"
                    />
                    <p className="text-xs text-slate-400 mt-1.5">Groups up to this size get FIT rates</p>
                </div>
                <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-2">
                        GIT MIN GROUP SIZE
                    </label>
                    <Input
                        type="number"
                        min={1}
                        value={gitMin}
                        onChange={e => setGitMin(Number(e.target.value))}
                        className="h-12 text-base border-slate-200 bg-white"
                    />
                    <p className="text-xs text-slate-400 mt-1.5">Groups of this size or above get GIT rates</p>
                </div>
            </div>

            {/* Current config summary */}
            <div className="bg-slate-100 rounded-lg px-4 py-3 mb-6">
                <p className="text-sm text-slate-700">
                    <span className="font-semibold">Current Config:</span>
                    {' '}FIT = 1–{fitMax} pax · GIT = {gitMin}+ pax
                </p>
            </div>

            {/* Rate tiers */}
            <div className="mb-6">
                <p className="text-sm font-semibold text-slate-700 mb-3">Rate Tiers (auto-computed)</p>
                <div className="grid grid-cols-4 gap-3">
                    <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-center">
                        <p className="text-xs font-semibold text-blue-500 mb-1.5">FIT Small</p>
                        <p className="text-xl font-bold text-slate-800">1-{fitSmallMax} pax</p>
                    </div>
                    <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-center">
                        <p className="text-xs font-semibold text-blue-500 mb-1.5">FIT Large</p>
                        <p className="text-xl font-bold text-slate-800">{fitLargeMin}-{fitMax} pax</p>
                    </div>
                    <div className="bg-green-50 border border-green-100 rounded-xl p-4 text-center">
                        <p className="text-xs font-semibold text-green-600 mb-1.5">GIT Small</p>
                        <p className="text-xl font-bold text-slate-800">{gitMin}-{gitSmallMax} pax</p>
                    </div>
                    <div className="bg-green-50 border border-green-100 rounded-xl p-4 text-center">
                        <p className="text-xs font-semibold text-green-600 mb-1.5">GIT Large</p>
                        <p className="text-xl font-bold text-slate-800">{gitLargeMin}+ pax</p>
                    </div>
                </div>
            </div>

            <div className="flex justify-end">
                <Button
                    onClick={handleSave}
                    disabled={upsert.isPending}
                    className="h-10 px-7 bg-[#1e3a5f] hover:bg-[#162d4a] text-white text-sm font-medium rounded-md"
                >
                    {upsert.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save Changes'}
                </Button>
            </div>
        </div>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function InventorySetupPage() {
    const [activeTab, setActiveTab] = useState<TabId>('vendor-categories');

    // Room types
    const roomTypes = useRoomTypes();
    const createRT  = useCreateRoomType();
    const deleteRT  = useDeleteRoomType();
    const updateRT  = useUpdateRoomType();

    // Vehicle types
    const vehicleTypes = useVehicleTypes();
    const createVT     = useCreateVehicleType();
    const deleteVT     = useDeleteVehicleType();
    const updateVT     = useUpdateVehicleType();

    // Permit types
    const permitTypes = usePermitTypes();
    const createPT    = useCreatePermitType();
    const deletePT    = useDeletePermitType();
    const updatePT    = useUpdatePermitType();

    // Product types
    const productTypes = useProductTypes();
    const createProd   = useCreateProductType();
    const deleteProd   = useDeleteProductType();
    const updateProd   = useUpdateProductType();

    // World area codes
    const worldAreas  = useWorldAreaCodes();
    const createWA    = useCreateWorldAreaCode();
    const deleteWA    = useDeleteWorldAreaCode();
    const updateWA    = useUpdateWorldAreaCode();

    /**
     * Sends PATCH sortOrder updates for each item in the new order.
     * Each repo exposes an `update(id, { sortOrder })` mutation.
     */
    const makeReorder =
        (updateFn: (id: string, dto: { sortOrder: number }) => Promise<any>) =>
        async (ids: string[]) => {
            await Promise.all(ids.map((id, idx) => updateFn(id, { sortOrder: idx })));
        };

    const renderTab = () => {
        switch (activeTab) {
            case 'vendor-categories':
                return <VendorCategoriesTab />;

            case 'room-types':
                return (
                    <DraggableSimpleList
                        title="Room Types"
                        description="Define room configurations used across accommodation services."
                        items={roomTypes.data ?? []}
                        isLoading={roomTypes.isLoading}
                        onCreate={async n => { await createRT.mutateAsync(n); toast.success('Added'); }}
                        onDelete={async id => { await deleteRT.mutateAsync(id); toast.success('Deleted'); }}
                        onReorder={makeReorder((id, dto) => updateRT.mutateAsync({ id, ...dto }))}
                    />
                );

            case 'vehicle-types':
                return (
                    <DraggableSimpleList
                        title="Vehicle Types"
                        description="Set vehicle options available for ground transport services."
                        items={vehicleTypes.data ?? []}
                        isLoading={vehicleTypes.isLoading}
                        onCreate={async n => { await createVT.mutateAsync(n); toast.success('Added'); }}
                        onDelete={async id => { await deleteVT.mutateAsync(id); toast.success('Deleted'); }}
                        onReorder={makeReorder((id, dto) => updateVT.mutateAsync({ id, ...dto }))}
                    />
                );

            case 'permit-types':
                return (
                    <DraggableSimpleList
                        title="Permit Types"
                        description="Manage permit categories required for trek and expedition products."
                        items={permitTypes.data ?? []}
                        isLoading={permitTypes.isLoading}
                        onCreate={async n => { await createPT.mutateAsync(n); toast.success('Added'); }}
                        onDelete={async id => { await deletePT.mutateAsync(id); toast.success('Deleted'); }}
                        onReorder={makeReorder((id, dto) => updatePT.mutateAsync({ id, ...dto }))}
                    />
                );

            case 'product-types':
                return (
                    <DraggableSimpleList
                        title="Product Types"
                        description="Define the high-level product categories used in itinerary building."
                        items={productTypes.data ?? []}
                        isLoading={productTypes.isLoading}
                        onCreate={async n => { await createProd.mutateAsync(n); toast.success('Added'); }}
                        onDelete={async id => { await deleteProd.mutateAsync(id); toast.success('Deleted'); }}
                        onReorder={makeReorder((id, dto) => updateProd.mutateAsync({ id, ...dto }))}
                    />
                );

            case 'world-area-codes':
                return (
                    <DraggableSimpleList
                        title="World Area Codes"
                        description="Define world area groupings for regional pricing and reporting."
                        items={(worldAreas.data ?? []).map(w => ({ id: w.id, name: `${w.code} — ${w.name}`, sortOrder: w.sortOrder, isActive: w.isActive }))}
                        isLoading={worldAreas.isLoading}
                        onCreate={async n => {
                            // Expect "CODE — Name" or just treat whole string as name with auto-code
                            const parts = n.split('—').map(s => s.trim());
                            await createWA.mutateAsync({ code: (parts[0] ?? n).toUpperCase(), name: parts[1] ?? n });
                            toast.success('Added');
                        }}
                        onDelete={async id => { await deleteWA.mutateAsync(id); toast.success('Deleted'); }}
                        onReorder={makeReorder((id, dto) => updateWA.mutateAsync({ id, ...dto }))}
                    />
                );

            case 'meal-plan-codes':    return <MealPlanTab />;
            case 'season-definitions': return <SeasonTab />;
            case 'fit-git-threshold':  return <FitGitTab />;
        }
    };

    const activeTabLabel = TABS.find(t => t.id === activeTab)?.label ?? '';

    const tabIcon = (id: TabId) => {
        const map: Partial<Record<TabId, string>> = {
            'season-definitions': '🌿',
            'meal-plan-codes':    '🍽️',
            'world-area-codes':   '🌐',
            'fit-git-threshold':  '📊',
            'vendor-categories':  '🏷️',
            'room-types':         '🛏️',
            'vehicle-types':      '🚐',
            'permit-types':       '📋',
            'product-types':      '📦',
        };
        return map[id] ?? '🏷️';
    };

    return (
        <div className="min-h-screen bg-[#eef0f3]">
            <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">

                {/* Page header */}
                <div className="flex items-start justify-between mb-5">
                    <div>
                        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                            Inventory & Vendor Setup
                        </h1>
                        <p className="text-sm text-slate-400 mt-0.5">Section 2.6 · Master lists for all modules</p>
                    </div>
                    <Button className="bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-semibold px-5 h-10 flex items-center gap-2">
                        Save All <ChevronDown className="w-4 h-4" />
                    </Button>
                </div>

                {/* Alert banner */}
                <div className="flex items-start gap-3 bg-[#eef3fb] border border-[#c3d5f0] rounded-lg px-4 py-3 mb-6">
                    <div className="w-5 h-5 mt-0.5 rounded-full border-2 border-[#5a87d0] flex items-center justify-center shrink-0">
                        <Info className="w-3 h-3 text-[#5a87d0]" />
                    </div>
                    <p className="text-sm text-[#2d5fa0]">
                        Changes in these master lists are referenced in M1, M3, M4, and will reflect system-wide.
                    </p>
                </div>

                {/* Main card */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">

                    {/* Underline tabs */}
                    <div className="flex overflow-x-auto border-b border-slate-200" style={{ scrollbarWidth: 'none' }}>
                        {TABS.map(tab => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={cn(
                                    'px-5 py-3.5 text-sm font-medium whitespace-nowrap transition-colors relative shrink-0',
                                    activeTab === tab.id
                                        ? 'text-[#1e3a5f] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-[#1e3a5f]'
                                        : 'text-slate-500 hover:text-slate-700',
                                )}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    {/* Tab body */}
                    <div className="p-6">
                        <div className="flex items-center gap-2 mb-1">
                            <span className="text-base">{tabIcon(activeTab)}</span>
                            <h2 className="text-base font-semibold text-slate-900">{activeTabLabel}</h2>
                        </div>
                        {renderTab()}
                    </div>
                </div>
            </div>
        </div>
    );
}