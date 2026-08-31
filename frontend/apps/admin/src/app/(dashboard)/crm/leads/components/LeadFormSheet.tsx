'use client';

import { useEffect, useState } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { Settings2 } from 'lucide-react';
import {
  Lead,
  CreateLeadPayload,
  UpdateLeadPayload,
} from '../../../../types/lead';
import { leadsApi } from '@/lib/api/leadsApi';
import { useLeadSources } from '@/lib/api/leadSourcesApi';
import { useInventoryAgents } from '@/lib/api/inventory';
import { ItineraryPicker, type SelectedItinerary } from '@/components/itinerary-picker';

const EMPTY_FORM: CreateLeadPayload = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  alternatePhone: '' as any,
  sourceId: undefined,
  agentId: undefined,
  itineraryId: undefined,
  adultsCount: 1,
  childrenCount: 0,
  infantsCount: 0,
  budgetMin: undefined,
  budgetMax: undefined,
  currency: 'USD',
  specialRequirements: '',
  notes: '',
};

export function LeadFormSheet({
  open,
  onOpenChange,
  lead,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing an existing lead; absent when creating a new one. */
  lead: Lead | null;
  onSaved: (lead: Lead) => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState<CreateLeadPayload>(EMPTY_FORM);
  const [itinerary, setItinerary] = useState<SelectedItinerary | null>(null);
  const [itineraryTouched, setItineraryTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  // ── Dynamic lead source + agent (Phase 5) ─────────────────────────────────
  const { data: sources = [] } = useLeadSources();
  const { data: agents = [] } = useInventoryAgents();
  const agentSource = sources.find((s) => s.isAgentSource);
  const selectedSource = sources.find((s) => s.id === form.sourceId);
  const isAgentSourceSelected = !!selectedSource?.isAgentSource;

  // Default a brand-new lead to the "Agent" source as soon as the sources
  // list has loaded (it isn't known yet on the very first render).
  useEffect(() => {
    if (!open || lead || form.sourceId || !agentSource) return;
    patch({ sourceId: agentSource.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lead, agentSource, form.sourceId]);

  useEffect(() => {
    if (!open) return;
    if (lead) {
      setForm({
        firstName: lead.firstName,
        lastName: lead.lastName ?? '',
        email: lead.email ?? '',
        phone: lead.phone ?? '',
        alternatePhone: lead.alternatePhone ?? '',
        sourceId: lead.sourceId ?? undefined,
        agentId: lead.agentId ?? undefined,
        itineraryId: lead.itineraryId ?? undefined,
        adultsCount: lead.adultsCount ?? 1,
        childrenCount: lead.childrenCount ?? 0,
        infantsCount: lead.infantsCount ?? 0,
        budgetMin: lead.budgetMin ?? undefined,
        budgetMax: lead.budgetMax ?? undefined,
        currency: lead.currency ?? 'USD',
        specialRequirements: lead.specialRequirements ?? '',
        notes: lead.notes ?? '',
      });
      setItinerary(
        lead.itinerary
          ? {
              id: lead.itinerary.id,
              title: lead.itinerary.title,
              destination: lead.itinerary.destination,
              startDate: lead.itinerary.startDate,
              endDate: lead.itinerary.endDate,
              groupSize: lead.itinerary.groupSize,
              status: lead.itinerary.status,
            }
          : null,
      );
    } else {
      setForm(EMPTY_FORM);
      setItinerary(null);
    }
    setItineraryTouched(false);
  }, [open, lead]);

  const patch = (p: Partial<CreateLeadPayload>) => setForm((f) => ({ ...f, ...p }));

  const handleItineraryChange = (next: SelectedItinerary | null) => {
    setItinerary(next);
    setItineraryTouched(true);
    patch({ itineraryId: next?.id });
  };

  const handleSave = async () => {
    if (!form.firstName.trim()) {
      toast({ title: 'First name is required', variant: 'destructive' });
      return;
    }
    if (isAgentSourceSelected && !form.agentId) {
      toast({ title: 'Please select an agent', description: 'The "Agent" source requires an agent to be picked.', variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      const payload: CreateLeadPayload | UpdateLeadPayload = {
        ...form,
        email: form.email?.trim() || undefined,
        phone: form.phone?.trim() || undefined,
        alternatePhone: (form as any).alternatePhone?.trim() || undefined,
        lastName: form.lastName?.trim() || undefined,
        specialRequirements: form.specialRequirements?.trim() || undefined,
        notes: form.notes?.trim() || undefined,
        budgetMin: form.budgetMin || undefined,
        budgetMax: form.budgetMax || undefined,
      };

      // Only send an itinerary instruction when the user actually touched
      // the picker this session — otherwise an untouched edit form would
      // re-send the same itineraryId every save, which is harmless but
      // needless, or (if the lead had no itinerary) send unlinkItinerary
      // unnecessarily.
      if (lead && itineraryTouched && !itinerary) {
        (payload as UpdateLeadPayload).unlinkItinerary = true;
        delete payload.itineraryId;
      }

      const saved = lead
        ? await leadsApi.update(lead.id, payload)
        : await leadsApi.create(payload as CreateLeadPayload);

      toast({ title: lead ? 'Lead updated' : 'Lead created', description: `${saved.firstName} ${saved.lastName ?? ''}`.trim() });
      onSaved(saved);
      onOpenChange(false);
    } catch (e: any) {
      toast({
        title: lead ? 'Failed to update lead' : 'Failed to create lead',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{lead ? 'Edit Lead' : 'New Lead'}</SheetTitle>
          <SheetDescription>
            {lead ? `Update details for ${lead.leadNumber}.` : 'Capture a new travel inquiry as a lead.'}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-5 px-4 pb-4">
          {/* Contact */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Contact</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="firstName">First name *</Label>
                <Input id="firstName" value={form.firstName} onChange={(e) => patch({ firstName: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lastName">Last name</Label>
                <Input id="lastName" value={form.lastName} onChange={(e) => patch({ lastName: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={form.email} onChange={(e) => patch({ email: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" value={form.phone} onChange={(e) => patch({ phone: e.target.value })} />
              </div>
            </div>
          </div>

          {/* Classification */}
          <div className="space-y-3 border-t border-border/70 pt-4">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Classification</p>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Lead source</Label>
                <Link
                  href="/crm/leads/sources"
                  target="_blank"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Settings2 className="h-3 w-3" /> Manage sources
                </Link>
              </div>
              <Select
                value={form.sourceId}
                onValueChange={(v) => patch({ sourceId: v, agentId: undefined })}
              >
                <SelectTrigger className="w-full"><SelectValue placeholder="Select a lead source" /></SelectTrigger>
                <SelectContent>
                  {sources.filter((s) => s.isActive).map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Agent picker — only shown when the selected source is the
                "Agent" source, and pulls the full agent list from inventory. */}
            {isAgentSourceSelected && (
              <div className="space-y-1.5">
                <Label>Agent</Label>
                <Select
                  value={form.agentId ?? ''}
                  onValueChange={(v) => patch({ agentId: v || undefined })}
                >
                  <SelectTrigger className="w-full"><SelectValue placeholder="Select an agent" /></SelectTrigger>
                  <SelectContent>
                    {agents.filter((a) => a.isActive).map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  The agent this lead was sourced through, from your agent inventory.
                </p>
              </div>
            )}
          </div>

          {/* Travel inquiry — now sourced from a linked itinerary instead of
              free-text destination/package/travel-date fields. Pick an
              existing (user-created) itinerary and its destination, dates,
              and group size flow onto this lead automatically. */}
          <div className="space-y-3 border-t border-border/70 pt-4">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Travel Inquiry</p>
            <div className="space-y-1.5">
              <Label>Itinerary</Label>
              <ItineraryPicker value={itinerary} onChange={handleItineraryChange} />
              <p className="text-[11px] text-muted-foreground">
                Destination, travel dates, and group size are pulled from the linked itinerary.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="adults">Adults</Label>
                <Input
                  id="adults"
                  type="number"
                  min={1}
                  value={form.adultsCount ?? 1}
                  onChange={(e) => patch({ adultsCount: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="children">Children</Label>
                <Input
                  id="children"
                  type="number"
                  min={0}
                  value={form.childrenCount ?? 0}
                  onChange={(e) => patch({ childrenCount: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="infants">Infants</Label>
                <Input
                  id="infants"
                  type="number"
                  min={0}
                  value={form.infantsCount ?? 0}
                  onChange={(e) => patch({ infantsCount: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="budgetMin">Budget min</Label>
                <Input
                  id="budgetMin"
                  type="number"
                  value={form.budgetMin ?? ''}
                  onChange={(e) => patch({ budgetMin: e.target.value ? Number(e.target.value) : undefined })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="budgetMax">Budget max</Label>
                <Input
                  id="budgetMax"
                  type="number"
                  value={form.budgetMax ?? ''}
                  onChange={(e) => patch({ budgetMax: e.target.value ? Number(e.target.value) : undefined })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="currency">Currency</Label>
                <Input id="currency" value={form.currency} onChange={(e) => patch({ currency: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="specialRequirements">Special requirements</Label>
              <Textarea
                id="specialRequirements"
                rows={2}
                value={form.specialRequirements}
                onChange={(e) => patch({ specialRequirements: e.target.value })}
              />
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1.5 border-t border-border/70 pt-4">
            <Label htmlFor="notes">Internal notes</Label>
            <Textarea id="notes" rows={3} value={form.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </div>
        </div>

        <SheetFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : lead ? 'Save changes' : 'Create lead'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}