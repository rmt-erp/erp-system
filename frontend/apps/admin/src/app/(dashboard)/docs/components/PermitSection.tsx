'use client';

import { FileText, Pencil, Trash2, DollarSign } from 'lucide-react';
import {
  DocSection, DocCard, StepList, Step, FieldList, FieldRow, Callout, PathTag, KindBadge,
} from './DocsUI';

const accent = { text: 'text-rose-700', bg: 'bg-rose-50', border: 'border-rose-200' };

export function PermitSection() {
  return (
    <DocSection
      id="permit"
      icon={FileText}
      accent={accent}
      eyebrow="Service · Permit"
      title="Permits"
      description="Entry permits, national park fees and trekking permits are managed as a Service — there's no separate vendor record for this category."
    >
      <div className="flex items-center gap-2">
        <KindBadge kind="service" label="Permit" color="bg-rose-50 text-rose-700 border-rose-200" />
        <PathTag>/services/add</PathTag>
      </div>

      <DocCard title="How to add a Permit service" icon={FileText}>
        <StepList>
          <Step number={1} title="Classification" where="Step 1 of 2">
            <FieldList>
              <FieldRow name="Service type" required type="select">Choose "Permit".</FieldRow>
              <FieldRow name="Partner Group" required type="select">
                Permit groups are tagged as either a <strong>USD group</strong> or an <strong>NPR group</strong> in
                Settings → Partner Groups — this changes how the selling price is described in step 2.
              </FieldRow>
            </FieldList>
          </Step>
          <Step number={2} title="Permit pricing" where="Step 2 of 2">
            <FieldList>
              <FieldRow name="Permit name" required type="text">e.g. "Sagarmatha National Park Entry".</FieldRow>
              <FieldRow name="Short description" type="text">e.g. "Per person, valid for 7 days".</FieldRow>
              <FieldRow name="Base price (USD)" required type="number" />
              <FieldRow name="Markup %" type="number">Pre-filled from the partner group; can be overridden per entry.</FieldRow>
              <FieldRow name="Valid from / Valid until" type="date">
                Entries are flagged "Expiring soon" inside 14 days and "Expired" once past the date — both show as a
                banner above the entry list.
              </FieldRow>
              <FieldRow name="Add another permit" type="repeatable">At least one entry with a name and base price is required to save.</FieldRow>
            </FieldList>
            <Callout tone="info" title="How selling price is calculated" >
              <span className="flex items-center gap-1.5"><DollarSign className="w-3 h-3" />For USD groups: selling = base × (1 + markup%). For NPR groups: selling = (base + markup%) ÷ the configured USD exchange rate.</span>
            </Callout>
            <Callout tone="tip" title="Agent Pricing (optional)">
              Same agent picker as other service categories — toggle on an inventory agent or add one manually.
            </Callout>
          </Step>
        </StepList>
      </DocCard>

      <div className="grid sm:grid-cols-2 gap-4">
        <DocCard title="Editing a Permit service" icon={Pencil}>
          <p className="text-xs text-stone-500 leading-relaxed">
            Open the service from the Services list and click <strong>Edit</strong> — every permit entry reopens pre-filled.
          </p>
        </DocCard>
        <DocCard title="Deleting a Permit service" icon={Trash2}>
          <p className="text-xs text-stone-500 leading-relaxed">
            Arm + confirm delete on the detail page, or select multiple from the list and use the bulk action bar.
          </p>
        </DocCard>
      </div>
    </DocSection>
  );
}