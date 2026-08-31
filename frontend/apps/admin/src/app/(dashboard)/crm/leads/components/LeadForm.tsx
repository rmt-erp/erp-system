'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2, Paperclip, Settings2, Upload, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { leadsApi } from '@/lib/api/leadsApi';
import { useLeadSources } from '@/lib/api/leadSourcesApi';
import { useInventoryAgents } from '@/lib/api/inventory';
import { ItineraryPicker, type SelectedItinerary } from '@/components/itinerary-picker';
import {
  CreateLeadPayload,
  UpdateLeadPayload,
  GuestGender,
  GuestRelationship,
  GuestRoomSharingPreference,
  GuestVisaStatus,
  LeadGuest,
} from '../../../../types/lead';

// ── Field option lists ──────────────────────────────────────────────────────

const GENDER_OPTIONS: { value: GuestGender; label: string }[] = [
  { value: GuestGender.MALE, label: 'Male' },
  { value: GuestGender.FEMALE, label: 'Female' },
  { value: GuestGender.OTHER, label: 'Other' },
  { value: GuestGender.PREFER_NOT_TO_SAY, label: 'Prefer not to say' },
];

const RELATIONSHIP_OPTIONS: { value: GuestRelationship; label: string }[] = [
  { value: GuestRelationship.SELF, label: 'Self' },
  { value: GuestRelationship.SPOUSE, label: 'Spouse' },
  { value: GuestRelationship.CHILD, label: 'Child' },
  { value: GuestRelationship.COLLEAGUE, label: 'Colleague' },
  { value: GuestRelationship.FRIEND, label: 'Friend' },
  { value: GuestRelationship.OTHER, label: 'Other' },
];

const VISA_STATUS_OPTIONS: { value: GuestVisaStatus; label: string }[] = [
  { value: GuestVisaStatus.REQUIRED, label: 'Required' },
  { value: GuestVisaStatus.NOT_REQUIRED, label: 'Not required' },
  { value: GuestVisaStatus.IN_PROCESS, label: 'In process' },
  { value: GuestVisaStatus.APPROVED, label: 'Approved' },
];

const ROOM_SHARING_OPTIONS: { value: GuestRoomSharingPreference; label: string }[] = [
  { value: GuestRoomSharingPreference.SINGLE, label: 'Single' },
  { value: GuestRoomSharingPreference.DOUBLE, label: 'Double' },
  { value: GuestRoomSharingPreference.TWIN, label: 'Twin' },
  { value: GuestRoomSharingPreference.TRIPLE, label: 'Triple' },
];

const CONTACT_METHOD_OPTIONS: { value: 'call' | 'email' | 'whatsapp'; label: string }[] = [
  { value: 'call', label: 'Call' },
  { value: 'email', label: 'Email' },
  { value: 'whatsapp', label: 'WhatsApp' },
];

function emptyGuest(relationship?: GuestRelationship): LeadGuest {
  return {
    fullName: '',
    dateOfBirth: '',
    gender: undefined,
    relationship,
    nationality: '',
    passportNumber: '',
    passportExpiryDate: '',
    passportScanUrl: '',
    visaStatus: undefined,
    dietaryPreference: '',
    medicalCondition: '',
    roomSharingPreference: undefined,
    roomSharingWith: '',
    frequentFlyerNumber: '',
  };
}

const EMPTY_FORM: CreateLeadPayload = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  alternatePhone: '',
  companyName: '',
  nationality: '',
  preferredLanguage: '',
  preferredContactMethod: undefined,
  address: '',
  city: '',
  country: '',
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
  guests: [emptyGuest(GuestRelationship.SELF)],
};

export interface LeadFormProps {
  /** 'create' renders the "New Lead" flow; 'edit' loads an existing lead and PATCHes it instead. */
  mode: 'create' | 'edit';
  /** Required when mode === 'edit'. */
  leadId?: string;
}

export function LeadForm({ mode, leadId }: LeadFormProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [form, setForm] = useState<CreateLeadPayload>(EMPTY_FORM);
  const [itinerary, setItinerary] = useState<SelectedItinerary | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
  // Only relevant in edit mode — blocks the form from rendering with empty
  // defaults for a beat before the existing lead's data lands.
  const [loadingLead, setLoadingLead] = useState(mode === 'edit');
  const [loadError, setLoadError] = useState<string | null>(null);

  const { data: sources = [] } = useLeadSources();
  const { data: agents = [] } = useInventoryAgents();
  const agentSource = sources.find((s) => s.isAgentSource);
  const selectedSource = sources.find((s) => s.id === form.sourceId);
  const isAgentSourceSelected = !!selectedSource?.isAgentSource;

  // Default to the "Agent" source as soon as sources have loaded — create
  // mode only. In edit mode we always defer to whatever source the lead
  // already has (loaded below), never override it.
  useEffect(() => {
    if (mode !== 'create') return;
    if (form.sourceId || !agentSource) return;
    patch({ sourceId: agentSource.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, agentSource]);

  // Edit mode: load the existing lead once and seed the form from it.
  useEffect(() => {
    if (mode !== 'edit' || !leadId) return;
    let cancelled = false;
    setLoadingLead(true);
    setLoadError(null);
    leadsApi
      .get(leadId)
      .then((lead) => {
        if (cancelled) return;
        setForm({
          firstName: lead.firstName,
          lastName: lead.lastName ?? '',
          email: lead.email ?? '',
          phone: lead.phone ?? '',
          alternatePhone: lead.alternatePhone ?? '',
          companyName: lead.companyName ?? '',
          nationality: lead.nationality ?? '',
          preferredLanguage: lead.preferredLanguage ?? '',
          preferredContactMethod: lead.preferredContactMethod ?? undefined,
          address: lead.address ?? '',
          city: lead.city ?? '',
          country: lead.country ?? '',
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
          guests: lead.guests?.length ? lead.guests : [emptyGuest(GuestRelationship.SELF)],
        });
        setItinerary(lead.itinerary ?? null);
      })
      .catch((e: any) => {
        if (cancelled) return;
        setLoadError(e?.response?.data?.message || e?.message || 'Failed to load lead');
      })
      .finally(() => {
        if (!cancelled) setLoadingLead(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, leadId]);

  const patch = (p: Partial<CreateLeadPayload>) => setForm((f) => ({ ...f, ...p }));

  // ── Guests auto-sized to pax count ─────────────────────────────────────────
  const totalPax = Math.max(
    1,
    (form.adultsCount ?? 0) + (form.childrenCount ?? 0) + (form.infantsCount ?? 0),
  );

  useEffect(() => {
    setForm((f) => {
      const current = f.guests ?? [];
      if (current.length === totalPax) return f;
      if (current.length < totalPax) {
        const additions = Array.from({ length: totalPax - current.length }, () => emptyGuest());
        return { ...f, guests: [...current, ...additions] };
      }
      return { ...f, guests: current.slice(0, totalPax) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalPax]);

  const patchGuest = (index: number, p: Partial<LeadGuest>) => {
    setForm((f) => {
      const guests = [...(f.guests ?? [])];
      guests[index] = { ...guests[index], ...p };
      return { ...f, guests };
    });
  };

  const handlePassportUpload = async (index: number, file: File) => {
    setUploadingIndex(index);
    try {
      const url = await leadsApi.uploadPassportScan(file);
      patchGuest(index, { passportScanUrl: url });
      toast({ title: 'Scan uploaded' });
    } catch (e: any) {
      toast({
        title: 'Upload failed',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    } finally {
      setUploadingIndex(null);
    }
  };

  const handleSave = async () => {
    if (!form.firstName.trim()) {
      toast({ title: 'First name is required', variant: 'destructive' });
      return;
    }
    if (isAgentSourceSelected && !form.agentId) {
      toast({
        title: 'Please select an agent',
        description: 'The "Agent" source requires an agent to be picked.',
        variant: 'destructive',
      });
      return;
    }

    setSaving(true);
    try {
      const payload: CreateLeadPayload = {
        ...form,
        email: form.email?.trim() || undefined,
        phone: form.phone?.trim() || undefined,
        alternatePhone: form.alternatePhone?.trim() || undefined,
        lastName: form.lastName?.trim() || undefined,
        companyName: form.companyName?.trim() || undefined,
        nationality: form.nationality?.trim() || undefined,
        preferredLanguage: form.preferredLanguage?.trim() || undefined,
        address: form.address?.trim() || undefined,
        city: form.city?.trim() || undefined,
        country: form.country?.trim() || undefined,
        specialRequirements: form.specialRequirements?.trim() || undefined,
        notes: form.notes?.trim() || undefined,
        budgetMin: form.budgetMin || undefined,
        budgetMax: form.budgetMax || undefined,
        itineraryId: itinerary?.id,
        // Drop entirely-blank guest rows (e.g. pax count was bumped up then
        // back down without filling in the extra row) — only send guests
        // that actually have a name.
        guests: (form.guests ?? []).filter((g) => g.fullName.trim()).map((g) => ({
          ...g,
          dateOfBirth: g.dateOfBirth || undefined,
          passportExpiryDate: g.passportExpiryDate || undefined,
          nationality: g.nationality?.trim() || undefined,
          passportNumber: g.passportNumber?.trim() || undefined,
          dietaryPreference: g.dietaryPreference?.trim() || undefined,
          medicalCondition: g.medicalCondition?.trim() || undefined,
          roomSharingWith: g.roomSharingWith?.trim() || undefined,
          frequentFlyerNumber: g.frequentFlyerNumber?.trim() || undefined,
          passportScanUrl: g.passportScanUrl || undefined,
        })) as any,
      };

      if (mode === 'edit' && leadId) {
        const saved = await leadsApi.update(leadId, payload as UpdateLeadPayload);
        toast({ title: 'Lead updated', description: `${saved.firstName} ${saved.lastName ?? ''}`.trim() });
        router.push(`/crm/leads/${saved.id}`);
      } else {
        const saved = await leadsApi.create(payload);
        toast({ title: 'Lead created', description: `${saved.firstName} ${saved.lastName ?? ''}`.trim() });
        router.push(`/crm/leads/${saved.id}`);
      }
    } catch (e: any) {
      toast({
        title: mode === 'edit' ? 'Failed to update lead' : 'Failed to create lead',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const cancelHref = mode === 'edit' && leadId ? `/crm/leads/${leadId}` : '/crm/leads';

  return (
    <Can
      permission={mode === 'edit' ? 'crm.leads.edit' : 'crm.leads.create'}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <AccessDeniedFallback mode="inline" action={mode === 'edit' ? 'edit leads' : 'create leads'} />
        </div>
      }
    >
      <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-6">
          <div className="flex items-center gap-3">
            <Link
              href={cancelHref}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {mode === 'edit' ? 'Edit Lead' : 'Create Lead'}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {mode === 'edit'
                  ? "Update this lead's details."
                  : 'Capture a new travel inquiry as a lead.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Button variant="outline" onClick={() => router.push(cancelHref)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving || loadingLead} className="shadow-sm">
              {saving ? (
                <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Saving…
                </>
              ) : mode === 'edit' ? (
                'Save Changes'
              ) : (
                'Save Lead'
              )}
            </Button>
          </div>
        </div>

        {mode === 'edit' && loadingLead ? (
          <div className="space-y-4">
            <div className="h-40 animate-pulse rounded-2xl bg-muted" />
            <div className="h-64 animate-pulse rounded-2xl bg-muted" />
            <div className="h-64 animate-pulse rounded-2xl bg-muted" />
          </div>
        ) : mode === 'edit' && loadError ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
            Couldn't load this lead: {loadError}
          </div>
        ) : (
          <>
        {/* 1. Lead Source & Assignment */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lead Source</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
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

            {isAgentSourceSelected && (
              <div className="space-y-1.5">
                <Label>Agent</Label>
                <Select
                  value={form.agentId ?? ''}
                  onValueChange={(v) => patch({ agentId: v || undefined })}
                >
                  <SelectTrigger className="w-full"><SelectValue placeholder="Select an agent" /></SelectTrigger>
                  <SelectContent>
                    {agents.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                        {a.isActive === false ? ' (inactive)' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 2. Primary Contact (Lead Person) */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Primary Contact (Lead Person)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="firstName">First name *</Label>
                <Input id="firstName" value={form.firstName} onChange={(e) => patch({ firstName: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lastName">Last name</Label>
                <Input id="lastName" value={form.lastName} onChange={(e) => patch({ lastName: e.target.value })} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="companyName">Company name</Label>
              <Input
                id="companyName"
                placeholder="For B2B — travel agents, corporates"
                value={form.companyName}
                onChange={(e) => patch({ companyName: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={form.email} onChange={(e) => patch({ email: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" value={form.phone} onChange={(e) => patch({ phone: e.target.value })} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="alternatePhone">Mobile / WhatsApp number</Label>
              <Input
                id="alternatePhone"
                value={form.alternatePhone}
                onChange={(e) => patch({ alternatePhone: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="nationality">Nationality</Label>
                <Input id="nationality" value={form.nationality} onChange={(e) => patch({ nationality: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="preferredLanguage">Preferred language</Label>
                <Input
                  id="preferredLanguage"
                  value={form.preferredLanguage}
                  onChange={(e) => patch({ preferredLanguage: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Preferred contact method</Label>
              <Select
                value={form.preferredContactMethod ?? ''}
                onValueChange={(v) => patch({ preferredContactMethod: v as any })}
              >
                <SelectTrigger className="w-full sm:w-64"><SelectValue placeholder="Select a method" /></SelectTrigger>
                <SelectContent>
                  {CONTACT_METHOD_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="address">Address</Label>
              <Input id="address" value={form.address} onChange={(e) => patch({ address: e.target.value })} />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="city">City</Label>
                <Input id="city" value={form.city} onChange={(e) => patch({ city: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="country">Country</Label>
                <Input id="country" value={form.country} onChange={(e) => patch({ country: e.target.value })} />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 3. Travel Inquiry — itinerary link + pax counts (drives the guest cards below) */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Travel Inquiry</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>Itinerary</Label>
              <ItineraryPicker
                value={itinerary}
                onChange={(next) => {
                  setItinerary(next);
                  patch({ itineraryId: next?.id });
                }}
              />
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
          </CardContent>
        </Card>

        {/* 4. Guests — one card per pax, auto-sized from adults + children + infants above */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Guests <span className="font-normal text-muted-foreground">({totalPax} pax)</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {(form.guests ?? []).map((guest, index) => (
              <div key={index} className="space-y-4 rounded-xl border border-border/70 p-4">
                <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  Guest {index + 1}
                </p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Guest full name</Label>
                    <Input
                      value={guest.fullName}
                      onChange={(e) => patchGuest(index, { fullName: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Date of birth</Label>
                    <DatePickerInput
                      value={guest.dateOfBirth ?? ''}
                      onChange={(v) => patchGuest(index, { dateOfBirth: v })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Gender</Label>
                    <Select
                      value={guest.gender ?? ''}
                      onValueChange={(v) => patchGuest(index, { gender: v as GuestGender })}
                    >
                      <SelectTrigger className="w-full"><SelectValue placeholder="Select gender" /></SelectTrigger>
                      <SelectContent>
                        {GENDER_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Relationship to lead contact</Label>
                    <Select
                      value={guest.relationship ?? ''}
                      onValueChange={(v) => patchGuest(index, { relationship: v as GuestRelationship })}
                    >
                      <SelectTrigger className="w-full"><SelectValue placeholder="Select relationship" /></SelectTrigger>
                      <SelectContent>
                        {RELATIONSHIP_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Nationality</Label>
                    <Input
                      value={guest.nationality ?? ''}
                      onChange={(e) => patchGuest(index, { nationality: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Frequent flyer / loyalty number</Label>
                    <Input
                      placeholder="Optional"
                      value={guest.frequentFlyerNumber ?? ''}
                      onChange={(e) => patchGuest(index, { frequentFlyerNumber: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Passport number</Label>
                    <Input
                      value={guest.passportNumber ?? ''}
                      onChange={(e) => patchGuest(index, { passportNumber: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Passport expiry date</Label>
                    <DatePickerInput
                      value={guest.passportExpiryDate ?? ''}
                      onChange={(v) => patchGuest(index, { passportExpiryDate: v })}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Passport / ID scan</Label>
                  <PassportScanField
                    value={guest.passportScanUrl ?? ''}
                    uploading={uploadingIndex === index}
                    onUpload={(file) => handlePassportUpload(index, file)}
                    onClear={() => patchGuest(index, { passportScanUrl: '' })}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Visa status</Label>
                  <Select
                    value={guest.visaStatus ?? ''}
                    onValueChange={(v) => patchGuest(index, { visaStatus: v as GuestVisaStatus })}
                  >
                    <SelectTrigger className="w-full sm:w-64"><SelectValue placeholder="Select visa status" /></SelectTrigger>
                    <SelectContent>
                      {VISA_STATUS_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Dietary preference / restriction</Label>
                    <Input
                      value={guest.dietaryPreference ?? ''}
                      onChange={(e) => patchGuest(index, { dietaryPreference: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Medical condition / special assistance</Label>
                    <Input
                      value={guest.medicalCondition ?? ''}
                      onChange={(e) => patchGuest(index, { medicalCondition: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Room sharing preference</Label>
                    <Select
                      value={guest.roomSharingPreference ?? ''}
                      onValueChange={(v) => patchGuest(index, { roomSharingPreference: v as GuestRoomSharingPreference })}
                    >
                      <SelectTrigger className="w-full"><SelectValue placeholder="Select room type" /></SelectTrigger>
                      <SelectContent>
                        {ROOM_SHARING_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Paired with</Label>
                    <Input
                      placeholder="e.g. Guest 2 — Jane Doe"
                      value={guest.roomSharingWith ?? ''}
                      onChange={(e) => patchGuest(index, { roomSharingWith: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            ))}
            <p className="text-[11px] text-muted-foreground">
              Guest cards match the Adults / Children / Infants counts above — change those to add or remove guests.
            </p>
          </CardContent>
        </Card>

        {/* 5. Notes */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Internal Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <Textarea id="notes" rows={3} value={form.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2.5 pb-4">
          <Button variant="outline" onClick={() => router.push(cancelHref)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving} className="shadow-sm">
            {saving ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Saving…
              </>
            ) : mode === 'edit' ? (
              'Save Changes'
            ) : (
              'Save Lead'
            )}
          </Button>
        </div>
          </>
        )}
      </div>
    </Can>
  );
}

// ── Passport/ID scan uploader ────────────────────────────────────────────────

function PassportScanField({
  value,
  uploading,
  onUpload,
  onClear,
}: {
  value: string;
  uploading: boolean;
  onUpload: (file: File) => void;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
        <a
          href={value}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 text-sm font-medium text-primary hover:underline"
        >
          <Paperclip className="h-3.5 w-3.5" /> View uploaded scan
        </a>
        <button
          type="button"
          onClick={onClear}
          className="text-muted-foreground hover:text-destructive transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUpload(file);
          e.target.value = '';
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
        className={cn('w-full sm:w-auto', uploading && 'opacity-70')}
      >
        {uploading ? (
          <>
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Uploading…
          </>
        ) : (
          <>
            <Upload className="mr-1.5 h-3.5 w-3.5" /> Upload passport / ID scan
          </>
        )}
      </Button>
      <p className="mt-1 text-[11px] text-muted-foreground">JPEG, PNG, WEBP, or PDF — up to 10MB.</p>
    </div>
  );
}