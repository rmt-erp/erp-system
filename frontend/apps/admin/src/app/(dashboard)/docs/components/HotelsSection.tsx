'use client';

import { Hotel, Star, Bed, UtensilsCrossed, Package, ShieldCheck, Pencil, Trash2, Tag, Wallet, ScrollText, LayoutDashboard, BedDouble, Utensils, CreditCard, FileText, Users, History } from 'lucide-react';
import {
  DocSection, DocCard, StepList, Step, FieldList, FieldRow, Callout, PathTag, KindBadge, FlowStrip, NavPath,
  InventorySource, DetailPreview,
} from './DocsUI';

const accent = { text: 'text-slate-700', bg: 'bg-slate-50', border: 'border-slate-200' };

const FLOW = [
  { icon: Tag, label: 'Classification', sub: 'Step 1' },
  { icon: Hotel, label: 'Basic Details', sub: 'Step 2' },
  { icon: Wallet, label: 'Financial', sub: 'Step 3' },
  { icon: Package, label: 'Products & Rates', sub: 'Step 4' },
  { icon: ScrollText, label: 'Policies', sub: 'Step 5' },
];

const HOTEL_TABS = [
  { icon: LayoutDashboard, label: 'Dashboard' },
  { icon: Hotel, label: 'Hotel Inventory' },
  { icon: BedDouble, label: 'Room Rates' },
  { icon: Utensils, label: 'Meals & Services' },
  { icon: Package, label: 'Packages' },
  { icon: CreditCard, label: 'Financial' },
  { icon: ShieldCheck, label: 'Policies' },
  { icon: FileText, label: 'Documents' },
  { icon: Users, label: 'Agent' },
  { icon: History, label: 'Change Logs' },
];

export function HotelsSection() {
  return (
    <DocSection
      id="hotels"
      icon={Hotel}
      accent={accent}
      eyebrow="Vendor · Hotel / Lodge"
      title="Hotels"
      description="Hotels are onboarded as a Vendor. All pricing — room rates, meals and packages — is entered directly on the vendor record, in one 5-step form."
    >
      <div className="flex items-center gap-2">
        <KindBadge kind="vendor" label="Hotel / Lodge" color="bg-slate-50 text-slate-700 border-slate-200" />
        <PathTag>/vendors/add</PathTag>
      </div>

      <NavPath path={['Sidebar', 'Vendors', 'Vendor Master']} end="+ Vendor" />

      <Callout tone="info" title="Before you start">
        Add the hotel's room types under Settings → Inventory if you want them selectable later, and confirm a
        Partner Group exists with the right FIT/GIT margins — both speed up step 1 and step 4.
      </Callout>

      <DocCard title="How to create a Hotel vendor" icon={Hotel}>
        <FlowStrip steps={FLOW} />
        <StepList>
          <Step number={1} title="Classification" where="Step 1 of 5">
            <FieldList>
              <FieldRow name="Vendor Category" required type="select">Choose "Hotel / Lodge".</FieldRow>
              <FieldRow name="Partner Group" required type="select">
                Defines the FIT % and GIT % margins automatically applied to every room, meal and package rate
                entered in step 4.
              </FieldRow>
            </FieldList>
            <InventorySource items={[
              { field: 'Partner Group', path: ['Sidebar', 'Settings', 'Partner Groups'], add: '+ Add Partner Group' },
            ]} />
          </Step>

          <Step number={2} title="Basic Details" where="Step 2 of 5">
            <p className="text-xs text-stone-500 -mt-1">Legal Entity</p>
            <FieldList>
              <FieldRow name="Registered Name" required type="text">Official company name, e.g. "Shangri-La Hotels Pvt Ltd".</FieldRow>
              <FieldRow name="ERP Code" type="auto-generated">Read-only, generated after you pick a category (e.g. HTL-001).</FieldRow>
              <FieldRow name="Business / Trade Name" type="text">The hotel's trading or brand name, if different.</FieldRow>
              <FieldRow name="Star Rating" type="1–5 stars">Tap a star to set; tap again to clear.</FieldRow>
              <FieldRow name="Description" type="textarea">Overview of services, specialties, location.</FieldRow>
            </FieldList>
            <p className="text-xs text-stone-500 mt-3 flex items-center gap-1.5"><Bed className="w-3.5 h-3.5" />Room Inventory</p>
            <FieldList>
              <FieldRow name="Room Type Name + Quantity" type="repeatable rows">
                Add one row per physical room type (e.g. "Deluxe BB", "Suite HB") with how many rooms of that type
                exist. These feed the room type selector in step 4.
              </FieldRow>
            </FieldList>
            <p className="text-xs text-stone-500 mt-3">Primary Contact</p>
            <FieldList>
              <FieldRow name="Contact Person" required type="text">Full name of the main point of contact.</FieldRow>
              <FieldRow name="Position" type="text">e.g. Sales Manager.</FieldRow>
              <FieldRow name="Phone Number" required type="tel">Auto-fills WhatsApp if it's left blank.</FieldRow>
              <FieldRow name="WhatsApp Number" type="tel">Override if different from the phone number.</FieldRow>
              <FieldRow name="Primary Email" required type="email" />
              <FieldRow name="Sales Email" type="email">Separate inbox for pricing queries, if any.</FieldRow>
              <FieldRow name="City" required type="text" />
              <FieldRow name="Street Address" type="textarea">Street, ward, district, province.</FieldRow>
            </FieldList>
          </Step>

          <Step number={3} title="Financial" where="Step 3 of 5">
            <FieldList>
              <FieldRow name="VAT / PAN Number" required type="text" />
              <FieldRow name="TDS Applicable" type="toggle">
                When on, shows the policy TDS rate (read-only, from Settings → Financial Policy) and an optional
                override rate.
              </FieldRow>
              <FieldRow name="Bank Name" required type="text" />
              <FieldRow name="Account Number" required type="text" />
              <FieldRow name="Contract Start / Contract End" required type="date">Validity window of the agreement.</FieldRow>
              <FieldRow name="Currency" type="select">NPR, USD, EUR, GBP or INR — defaults to NPR.</FieldRow>
              <FieldRow name="Internal Rating" type="1–5 stars">Your own quality rating, separate from Star Rating.</FieldRow>
            </FieldList>
          </Step>

          <Step number={4} title="Products & Rates" where="Step 4 of 5">
            <p className="text-xs text-stone-500 -mt-1 flex items-center gap-1.5"><Bed className="w-3.5 h-3.5" />Room Types</p>
            <InventorySource items={[
              { field: 'Room Type Name', path: ['Sidebar', 'Settings', 'Inventory Setup', 'Room Types'], add: '+ Add Room Type' },
            ]} />
            <FieldList>
              <FieldRow name="Room Type Name + Description" required type="text">One block per saleable room type.</FieldRow>
              <FieldRow name="Seasons" required type="repeatable">
                Each room type needs at least one season: a name, a validity date range (From/To), and Nett / FIT / GIT
                rates per occupancy tier (e.g. Single, Twin Sharing). FIT and GIT are calculated automatically from
                the partner group margin but can be edited per row.
              </FieldRow>
            </FieldList>
            <p className="text-xs text-stone-500 mt-3 flex items-center gap-1.5"><UtensilsCrossed className="w-3.5 h-3.5" />Meal Services</p>
            <FieldList>
              <FieldRow name="Meal Name" type="text">e.g. Breakfast, Gala Dinner, Airport Pick-up.</FieldRow>
              <FieldRow name="Unit" type="select">Per Person or Per Transfer.</FieldRow>
              <FieldRow name="Nett / FIT / GIT Rate" type="number" />
              <FieldRow name="Mandatory" type="toggle">Marks the meal as always included rather than optional.</FieldRow>
            </FieldList>
            <p className="text-xs text-stone-500 mt-3 flex items-center gap-1.5"><Package className="w-3.5 h-3.5" />Packages &amp; Itineraries</p>
            <FieldList>
              <FieldRow name="Package Name + Duration" type="text">Duration preset, e.g. "3N/4D".</FieldRow>
              <FieldRow name="Description + Inclusions" type="text">Free-text inclusions, e.g. "BB, Airport transfers".</FieldRow>
              <FieldRow name="Day-by-day Itinerary" type="repeatable">Day number, title and activities per day.</FieldRow>
              <FieldRow name="Pricing Tiers" type="repeatable">Label (e.g. Single Room) with Nett / FIT / GIT pricing.</FieldRow>
              <FieldRow name="Valid From / Until" type="date" />
            </FieldList>
            <Callout tone="tip" title="Agent Pricing (optional)">
              Toggle on to set a per-agent currency and markup override that takes priority over the standard FIT/GIT rates.
            </Callout>
          </Step>

          <Step number={5} title="Policies" where="Step 5 of 5">
            <FieldList>
              <FieldRow name="Child Policy" type="repeatable">
                Label, age range, charge type (% of adult or fixed amount), FIT/GIT value, and whether an extra bed
                is required.
              </FieldRow>
              <FieldRow name="Payment Conditions" type="repeatable">
                Event (Sending Invoice or Travel Date) with days after invoice / before check-in / before check-out, plus a note.
              </FieldRow>
              <FieldRow name="Cancellation Policy" type="repeatable">
                Days before arrival, charge type (% or fixed) and charge value, plus a note.
              </FieldRow>
              <FieldRow name="KYC & Compliance Documents" type="file upload">
                PAN/VAT Registration, Company Registration, Tax Clearance Certificate, Signed Master Agreement,
                Business License, Insurance Details — all optional and can be uploaded later. Accepts PDF, JPG, PNG.
              </FieldRow>
            </FieldList>
            <Callout tone="success">
              Clicking <strong>Complete Registration</strong> saves the vendor as <strong>Active</strong> immediately —
              documents don't block activation.
            </Callout>
          </Step>
        </StepList>
      </DocCard>

      <DocCard title="Where to view it after saving" subtitle="Vendor detail page" icon={Hotel}>
        <DetailPreview
          title="Shangri-La Hotels Pvt Ltd"
          subtitle="HTL-001 · Hotel / Lodge"
          tabs={HOTEL_TABS}
          activeTab="Dashboard"
          viewPath={['Vendors', 'Vendor Master', 'open the hotel']}
        />
      </DocCard>

      <div className="grid sm:grid-cols-2 gap-4">
        <DocCard title="Editing a Hotel vendor" icon={Pencil}>
          <p className="text-xs text-stone-500 leading-relaxed">
            Open the vendor from Vendor Master, click <strong>Edit</strong>. The same 5-step form reopens pre-filled
            with its current details — update any field and save.
          </p>
        </DocCard>
        <DocCard title="Deleting a Hotel vendor" icon={Trash2}>
          <p className="text-xs text-stone-500 leading-relaxed">
            On the vendor's detail page, click <strong>Delete</strong> to arm the confirmation, then click
            <strong> Confirm delete</strong>. To remove several at once, select them in Vendor Master and use the
            bulk action bar's Delete button.
          </p>
        </DocCard>
      </div>
    </DocSection>
  );
}