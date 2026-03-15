'use client';

import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { Loader2, Check, X, Trash2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
    useFinancialPolicy, useUpdateFinancialPolicy,
    useCostCentres, useCreateCostCentre, useUpdateCostCentre, useDeleteCostCentre,
    useExpenseCategories, useCreateExpenseCategory, useUpdateExpenseCategory, useDeleteExpenseCategory,
    FinancialPolicy, CommissionTier,
} from '@/lib/api/financial-policy';

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildPreview(prefix: string, fyCode: string, digits: number) {
    return `${prefix}-${fyCode}-${'0'.repeat(digits - 1)}1`;
}

// ── Shared components ─────────────────────────────────────────────────────────

function Section({ emoji, title, subtitle, action, children }: {
    emoji: string; title: string; subtitle?: string;
    action?: React.ReactNode; children: React.ReactNode;
}) {
    return (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                    <span className="text-xl">{emoji}</span>
                    <div>
                        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
                        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
                    </div>
                </div>
                {action}
            </div>
            <div className="px-6 py-5">{children}</div>
        </div>
    );
}

function ToggleRow({ label, description, checked, onChange }: {
    label: string; description: string; checked: boolean; onChange: (v: boolean) => void;
}) {
    return (
        <div className="flex items-center justify-between py-4 border-b border-slate-100 last:border-0">
            <div>
                <p className="text-sm font-medium text-slate-800">{label}</p>
                <p className="text-xs text-slate-500 mt-0.5">{description}</p>
            </div>
            <Switch checked={checked} onCheckedChange={onChange} />
        </div>
    );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
    return (
        <p className="text-[10px] font-semibold tracking-widest text-slate-400 uppercase mb-1.5">
            {children}
        </p>
    );
}

function NumberingRow({ label, prefix, fyCode, digits, onPrefix, onFyCode, onDigits }: {
    label: string; prefix: string; fyCode: string; digits: number;
    onPrefix: (v: string) => void; onFyCode: (v: string) => void; onDigits: (v: number) => void;
}) {
    return (
        <div className="mb-5 last:mb-0">
            <p className="text-[11px] font-semibold tracking-widest text-slate-400 uppercase mb-3">{label}</p>
            <div className="flex items-end gap-3 flex-wrap">
                <div>
                    <FieldLabel>Prefix</FieldLabel>
                    <Input value={prefix} onChange={e => onPrefix(e.target.value.toUpperCase())}
                        className="w-20 h-9 text-sm font-mono bg-slate-50 border-slate-200" maxLength={10} />
                </div>
                <span className="text-slate-400 pb-2">–</span>
                <div>
                    <FieldLabel>FY Code</FieldLabel>
                    <Input value={fyCode} onChange={e => onFyCode(e.target.value)}
                        className="w-20 h-9 text-sm font-mono bg-slate-50 border-slate-200" maxLength={6} />
                </div>
                <span className="text-slate-400 pb-2">–</span>
                <div>
                    <FieldLabel>Digits</FieldLabel>
                    <Select value={String(digits)} onValueChange={v => onDigits(Number(v))}>
                        <SelectTrigger className="w-20 h-9 text-sm bg-slate-50 border-slate-200"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {[3,4,5,6,7,8].map(d => <SelectItem key={d} value={String(d)}>{d}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
                <div className="flex-1 min-w-[180px]">
                    <FieldLabel>Preview</FieldLabel>
                    <div className="h-9 px-3 flex items-center bg-slate-50 border border-slate-200 rounded-md">
                        <span className="text-sm font-mono text-slate-600">{buildPreview(prefix, fyCode, digits)}</span>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ── Expense Categories Section ────────────────────────────────────────────────

function ExpenseCategoriesSection() {
    const { data: cats = [], isLoading } = useExpenseCategories();
    const create = useCreateExpenseCategory();
    const update = useUpdateExpenseCategory();
    const remove = useDeleteExpenseCategory();

    const [newName, setNewName] = useState('');
    const [editId, setEditId] = useState<string | null>(null);
    const [editName, setEditName] = useState('');

    const handleAdd = async () => {
        if (!newName.trim()) return;
        try {
            await create.mutateAsync({ name: newName.trim() });
            setNewName('');
            toast.success('Category added');
        } catch (e: any) {
            toast.error(e?.response?.data?.message ?? 'Failed to add');
        }
    };

    const handleSaveEdit = async (id: string) => {
        if (!editName.trim()) return;
        try {
            await update.mutateAsync({ id, name: editName.trim() });
            setEditId(null);
            toast.success('Updated');
        } catch { toast.error('Failed to update'); }
    };

    return (
        <Section emoji="📂" title="Expense Categories" subtitle="Master list — editable in Finance module"
            action={
                <button onClick={() => document.getElementById('new-cat-input')?.focus()}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded border border-slate-200 hover:bg-slate-50 transition-colors">
                    + Add Category
                </button>
            }>
            {isLoading ? (
                <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
            ) : (
                <div className="space-y-1">
                    {cats.map(cat => (
                        <div key={cat.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-slate-50 group transition-colors">
                            <div className="w-2 h-2 rounded-full bg-slate-300 shrink-0" />
                            {editId === cat.id ? (
                                <Input value={editName} onChange={e => setEditName(e.target.value)}
                                    className="flex-1 h-7 text-sm" autoFocus
                                    onKeyDown={e => { if (e.key === 'Enter') handleSaveEdit(cat.id); if (e.key === 'Escape') setEditId(null); }} />
                            ) : (
                                <span className="flex-1 text-sm text-slate-700">{cat.name}</span>
                            )}
                            <span className={cn('text-[10px] px-1.5 py-0.5 rounded font-medium',
                                cat.isActive ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-400')}>
                                {cat.isActive ? 'Active' : 'Inactive'}
                            </span>
                            <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                {editId === cat.id ? (
                                    <>
                                        <button onClick={() => handleSaveEdit(cat.id)} className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"><Check className="w-3.5 h-3.5" /></button>
                                        <button onClick={() => setEditId(null)} className="p-1 text-slate-400 hover:bg-slate-100 rounded"><X className="w-3.5 h-3.5" /></button>
                                    </>
                                ) : (
                                    <>
                                        <button onClick={() => { setEditId(cat.id); setEditName(cat.name); }}
                                            className="text-xs text-slate-400 hover:text-slate-700 px-2 py-1 rounded hover:bg-slate-100">Edit</button>
                                        <button onClick={() => remove.mutate(cat.id)}
                                            className="p-1 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded"><Trash2 className="w-3.5 h-3.5" /></button>
                                    </>
                                )}
                            </div>
                        </div>
                    ))}
                    {cats.length === 0 && (
                        <p className="text-sm text-slate-400 text-center py-4">No categories yet — add one below</p>
                    )}
                    {/* Add row */}
                    <div className="flex gap-2 pt-3 border-t border-slate-100 mt-2">
                        <Input id="new-cat-input" placeholder="Category name (e.g. Accommodation)"
                            value={newName} onChange={e => setNewName(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && handleAdd()}
                            className="flex-1 h-8 text-sm bg-slate-50 border-slate-200" />
                        <Button size="sm" onClick={handleAdd} disabled={create.isPending || !newName.trim()}
                            className="h-8 px-3 bg-slate-800 hover:bg-slate-700 text-white text-xs">
                            {create.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : '+ Add'}
                        </Button>
                    </div>
                </div>
            )}
        </Section>
    );
}

// ── Cost Centre Section ───────────────────────────────────────────────────────

function CostCentreSection() {
    const { data: centres = [], isLoading } = useCostCentres();
    const create = useCreateCostCentre();
    const update = useUpdateCostCentre();
    const remove = useDeleteCostCentre();

    const [newCode, setNewCode] = useState('');
    const [newName, setNewName] = useState('');
    const [editId, setEditId] = useState<string | null>(null);
    const [editName, setEditName] = useState('');

    const handleAdd = async () => {
        if (!newCode.trim() || !newName.trim()) return;
        try {
            await create.mutateAsync({ code: newCode.toUpperCase(), name: newName });
            setNewCode(''); setNewName('');
            toast.success('Cost centre added');
        } catch (e: any) { toast.error(e?.response?.data?.message ?? 'Failed to add'); }
    };

    const handleSaveEdit = async (id: string) => {
        if (!editName.trim()) return;
        try {
            await update.mutateAsync({ id, name: editName });
            setEditId(null);
            toast.success('Updated');
        } catch { toast.error('Failed to update'); }
    };

    return (
        <Section emoji="🗂️" title="Cost Centre Codes"
            action={
                <button onClick={() => document.getElementById('new-cc-code')?.focus()}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded border border-slate-200 hover:bg-slate-50 transition-colors">
                    + Add Code
                </button>
            }>
            <div className="-mx-6 -mb-5">
                <div className="grid grid-cols-[120px_1fr_140px_80px] gap-4 px-6 py-2 border-b border-slate-100">
                    {['CODE','NAME / DESCRIPTION','STATUS',''].map(h => (
                        <span key={h} className="text-[10px] font-semibold tracking-widest text-slate-400 uppercase">{h}</span>
                    ))}
                </div>
                {isLoading ? (
                    <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
                ) : centres.length === 0 ? (
                    <div className="text-center py-8 text-slate-400 text-sm">No cost centres yet</div>
                ) : centres.map(c => (
                    <div key={c.id} className="grid grid-cols-[120px_1fr_140px_80px] gap-4 items-center px-6 py-3 border-b border-slate-100 hover:bg-slate-50/60 transition-colors">
                        <span className="text-xs font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-1 rounded w-fit">{c.code}</span>
                        {editId === c.id ? (
                            <Input value={editName} onChange={e => setEditName(e.target.value)} className="h-7 text-sm" autoFocus
                                onKeyDown={e => { if (e.key === 'Enter') handleSaveEdit(c.id); if (e.key === 'Escape') setEditId(null); }} />
                        ) : (
                            <span className="text-sm text-slate-700">{c.name}</span>
                        )}
                        <span className={cn('inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded-full font-medium w-fit',
                            c.isActive ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' : 'bg-slate-100 text-slate-500')}>
                            <span className={cn('w-1.5 h-1.5 rounded-full', c.isActive ? 'bg-emerald-500' : 'bg-slate-400')} />
                            {c.isActive ? 'Active' : 'Inactive'}
                        </span>
                        <div className="flex items-center gap-1">
                            {editId === c.id ? (
                                <>
                                    <button onClick={() => handleSaveEdit(c.id)} className="text-emerald-600 hover:text-emerald-700 p-1 rounded hover:bg-emerald-50"><Check className="w-3.5 h-3.5" /></button>
                                    <button onClick={() => setEditId(null)} className="text-slate-400 p-1 rounded hover:bg-slate-100"><X className="w-3.5 h-3.5" /></button>
                                </>
                            ) : (
                                <button onClick={() => { setEditId(c.id); setEditName(c.name); }}
                                    className="text-slate-400 hover:text-slate-700 text-sm px-2 py-1 rounded hover:bg-slate-100">Edit</button>
                            )}
                        </div>
                    </div>
                ))}
                <div className="flex items-center gap-2 px-6 py-3">
                    <Input id="new-cc-code" placeholder="CODE" value={newCode} onChange={e => setNewCode(e.target.value.toUpperCase())}
                        className="w-24 h-8 text-xs font-mono uppercase bg-slate-50" maxLength={20}
                        onKeyDown={e => e.key === 'Enter' && handleAdd()} />
                    <Input placeholder="Name / description" value={newName} onChange={e => setNewName(e.target.value)}
                        className="flex-1 h-8 text-sm bg-slate-50" onKeyDown={e => e.key === 'Enter' && handleAdd()} />
                    <Button size="sm" onClick={handleAdd} disabled={create.isPending || !newCode || !newName}
                        className="h-8 px-3 bg-slate-800 hover:bg-slate-700 text-white text-xs">
                        {create.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : '+ Add'}
                    </Button>
                </div>
            </div>
        </Section>
    );
}

// ── Commission Settings Section ───────────────────────────────────────────────

function CommissionSection({ form, set }: { form: Partial<FinancialPolicy>; set: (k: any, v: any) => void }) {
    const tiers: CommissionTier[] = form.commissionTiers ?? [];

    const addTier = () => set('commissionTiers', [...tiers, { upTo: null, pct: 0 }]);
    const removeTier = (i: number) => set('commissionTiers', tiers.filter((_, idx) => idx !== i));
    const updateTier = (i: number, field: keyof CommissionTier, value: any) => {
        const updated = tiers.map((t, idx) => idx === i ? { ...t, [field]: value === '' ? null : Number(value) } : t);
        set('commissionTiers', updated);
    };

    return (
        <Section emoji="💰" title="Commission Settings" subtitle="Define how commissions are calculated">
            <div className="space-y-5">
                {/* Type selector */}
                <div>
                    <FieldLabel>Commission Type</FieldLabel>
                    <div className="flex gap-2 flex-wrap">
                        {[
                            { value: 'percentage', label: 'Percentage of Sale' },
                            { value: 'flat_fee',   label: 'Flat Fee' },
                            { value: 'tiered',     label: 'Tiered Commission' },
                        ].map(opt => (
                            <button key={opt.value}
                                onClick={() => set('commissionType', opt.value)}
                                className={cn(
                                    'px-4 py-2 rounded-lg text-sm font-medium border transition-colors',
                                    form.commissionType === opt.value
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400',
                                )}>
                                {opt.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Percentage */}
                {form.commissionType === 'percentage' && (
                    <div className="w-40">
                        <FieldLabel>Default Rate (%)</FieldLabel>
                        <Input type="number" value={form.defaultCommissionPct ?? ''}
                            onChange={e => set('defaultCommissionPct', Number(e.target.value))}
                            className="h-10 text-base font-medium bg-slate-50 border-slate-200" />
                    </div>
                )}

                {/* Flat fee */}
                {form.commissionType === 'flat_fee' && (
                    <div className="w-48">
                        <FieldLabel>Flat Fee Amount (NPR)</FieldLabel>
                        <Input type="number" value={form.commissionFlatFee ?? ''}
                            onChange={e => set('commissionFlatFee', Number(e.target.value))}
                            className="h-10 text-base font-medium bg-slate-50 border-slate-200" />
                    </div>
                )}

                {/* Tiered */}
                {form.commissionType === 'tiered' && (
                    <div>
                        <FieldLabel>Tiers</FieldLabel>
                        <div className="space-y-2">
                            {tiers.map((tier, i) => (
                                <div key={i} className="flex items-center gap-3">
                                    <span className="text-xs text-slate-400 w-16">Up to</span>
                                    <Input type="number" placeholder="∞" value={tier.upTo ?? ''}
                                        onChange={e => updateTier(i, 'upTo', e.target.value)}
                                        className="w-28 h-8 text-sm bg-slate-50 border-slate-200" />
                                    <span className="text-xs text-slate-400">→</span>
                                    <Input type="number" placeholder="%" value={tier.pct}
                                        onChange={e => updateTier(i, 'pct', e.target.value)}
                                        className="w-20 h-8 text-sm bg-slate-50 border-slate-200" />
                                    <span className="text-xs text-slate-400">%</span>
                                    <button onClick={() => removeTier(i)}
                                        className="text-slate-300 hover:text-red-500 p-1 rounded hover:bg-red-50">
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            ))}
                            <button onClick={addTier}
                                className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 mt-1 px-2 py-1.5 rounded hover:bg-slate-100 transition-colors">
                                <Plus className="w-3.5 h-3.5" /> Add tier
                            </button>
                        </div>
                    </div>
                )}

                {/* Applies to */}
                <div>
                    <FieldLabel>Configurable Per</FieldLabel>
                    <div className="flex gap-4">
                        {[
                            { key: 'commissionAppliesToVendor' as const, label: 'Vendor' },
                            { key: 'commissionAppliesToAgent'  as const, label: 'Agent'  },
                        ].map(({ key, label }) => (
                            <label key={key} className="flex items-center gap-2 cursor-pointer select-none">
                                <input type="checkbox" checked={!!form[key]}
                                    onChange={e => set(key, e.target.checked)}
                                    className="w-4 h-4 rounded accent-slate-800" />
                                <span className="text-sm text-slate-700">{label}</span>
                            </label>
                        ))}
                    </div>
                </div>

                <ToggleRow label="Show Commission on Invoice"
                    description="Display agent commission on invoice PDF"
                    checked={!!form.showCommissionOnInvoice}
                    onChange={v => set('showCommissionOnInvoice', v)} />
            </div>
        </Section>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function FinancialPolicyPage() {
    const { data, isLoading } = useFinancialPolicy();
    const updatePolicy = useUpdateFinancialPolicy();
    const [form, setForm] = useState<Partial<FinancialPolicy>>({});
    const [isDirty, setIsDirty] = useState(false);

    useEffect(() => {
        if (data) { setForm(data); setIsDirty(false); }
    }, [data]);

    const set = useCallback(<K extends keyof FinancialPolicy>(key: K, value: FinancialPolicy[K]) => {
        setForm(prev => ({ ...prev, [key]: value }));
        setIsDirty(true);
    }, []);

    const handleSave = async () => {
        try {
            await updatePolicy.mutateAsync(form);
            setIsDirty(false);
            toast.success('Financial policy saved');
        } catch { toast.error('Failed to save policy'); }
    };

    if (isLoading) return (
        <div className="flex items-center justify-center h-64">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
        </div>
    );

    return (
        <div className="min-h-screen bg-[#f5f5f0]">
            <div className="max-w-3xl mx-auto px-6 py-8">

                {/* Header */}
                <div className="flex items-start justify-between mb-8">
                    <div>
                        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Financial Policy</h1>
                        <p className="text-sm text-slate-500 mt-1">Section 2.5 · TDS, VAT, numbering, cost centres</p>
                    </div>
                    <Button onClick={handleSave} disabled={updatePolicy.isPending || !isDirty}
                        className="bg-slate-900 hover:bg-slate-800 text-white font-semibold px-5">
                        {updatePolicy.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving…</> : 'Save All'}
                    </Button>
                </div>

                <div className="space-y-5">

                    {/* Tax Rates & Payment Terms */}
                    <Section emoji="⚖️" title="Tax Rates & Payment Terms">
                        <div className="grid grid-cols-3 gap-4 mb-6">
                            {[
                                { label: 'TDS Rate (%)', key: 'tdsRate' as const, hint: 'Nepal standard: 15%' },
                                { label: 'VAT Rate (%)', key: 'vatRate' as const, hint: 'Nepal standard: 13%' },
                                { label: 'Payment Terms (Days)', key: 'paymentTermsDays' as const },
                            ].map(({ label, key, hint }) => (
                                <div key={key}>
                                    <Label className="text-[10px] uppercase tracking-widest text-slate-400 font-semibold">{label}</Label>
                                    <Input type="number" value={(form as any)[key] ?? ''}
                                        onChange={e => set(key, Number(e.target.value))}
                                        className="mt-1.5 h-11 text-base font-medium bg-white border-slate-200" />
                                    {hint && <p className="text-[11px] text-slate-400 mt-1">{hint}</p>}
                                </div>
                            ))}
                        </div>
                        <div className="grid grid-cols-2 gap-4 mb-6">
                            {[
                                { label: 'Default Commission (%)', key: 'defaultCommissionPct' as const },
                                { label: 'Overdue Alert (Days)',   key: 'overdueAlertDays' as const },
                            ].map(({ label, key }) => (
                                <div key={key}>
                                    <Label className="text-[10px] uppercase tracking-widest text-slate-400 font-semibold">{label}</Label>
                                    <Input type="number" value={(form as any)[key] ?? ''}
                                        onChange={e => set(key, Number(e.target.value))}
                                        className="mt-1.5 h-11 text-base font-medium bg-white border-slate-200" />
                                </div>
                            ))}
                        </div>
                        <div className="border-t border-slate-100 pt-1">
                            <ToggleRow label="TDS Auto-calculate" description="Compute TDS on all vendor & guide payments"
                                checked={!!form.tdsAutoCalculate} onChange={v => set('tdsAutoCalculate', v)} />
                            <ToggleRow label="VAT Auto-apply" description="Apply VAT to applicable service lines on invoices"
                                checked={!!form.vatAutoApply} onChange={v => set('vatAutoApply', v)} />
                        </div>
                    </Section>

                    {/* Document Numbering */}
                    <Section emoji="🔢" title="Document Numbering" subtitle="Auto-number format for all documents">
                        <NumberingRow label="Receipt"
                            prefix={form.receiptPrefix ?? 'REC'} fyCode={form.receiptFyCode ?? '2081'} digits={form.receiptDigits ?? 5}
                            onPrefix={v => set('receiptPrefix', v)} onFyCode={v => set('receiptFyCode', v)} onDigits={v => set('receiptDigits', v)} />
                        <NumberingRow label="Invoice"
                            prefix={form.invoicePrefix ?? 'INV'} fyCode={form.invoiceFyCode ?? '2081'} digits={form.invoiceDigits ?? 5}
                            onPrefix={v => set('invoicePrefix', v)} onFyCode={v => set('invoiceFyCode', v)} onDigits={v => set('invoiceDigits', v)} />
                        <NumberingRow label="Budget Reference"
                            prefix={form.budgetPrefix ?? 'BUD'} fyCode={form.budgetFyCode ?? '2081'} digits={form.budgetDigits ?? 5}
                            onPrefix={v => set('budgetPrefix', v)} onFyCode={v => set('budgetFyCode', v)} onDigits={v => set('budgetDigits', v)} />
                        <NumberingRow label="Extra Sales Ref"
                            prefix={form.extraSalesPrefix ?? 'EX'} fyCode={form.extraSalesFyCode ?? '2081'} digits={form.extraSalesDigits ?? 5}
                            onPrefix={v => set('extraSalesPrefix', v)} onFyCode={v => set('extraSalesFyCode', v)} onDigits={v => set('extraSalesDigits', v)} />
                    </Section>

                    {/* Expense Categories */}
                    <ExpenseCategoriesSection />

                    {/* Cost Centres */}
                    <CostCentreSection />

                    {/* Commission */}
                    <CommissionSection form={form} set={set} />

                </div>
            </div>
        </div>
    );
}