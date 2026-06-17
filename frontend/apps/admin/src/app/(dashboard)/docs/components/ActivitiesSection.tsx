'use client';

import { Activity, Pencil, Trash2 } from 'lucide-react';
import {
  DocSection, DocCard, StepList, Step, FieldList, FieldRow, Callout, PathTag, KindBadge,
} from './DocsUI';

const accent = { text: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200' };

export function ActivitiesSection() {
  return (
    <DocSection
      id="activities"
      icon={Activity}
      accent={accent}
      eyebrow="Service · Activities"
      title="Activities"
      description="Tours, excursions and curated experiences are managed as a Service. This is a different record from an Activity Supplier vendor — see the Activity Suppliers section below for the vendor side."
    >
      <div className="flex items-center gap-2">
        <KindBadge kind="service" label="Activities" color="bg-violet-50 text-violet-700 border-violet-200" />
        <PathTag>/services/add</PathTag>
      </div>

      <Callout tone="info" title="No partner group needed">
        Activities is the one service category that skips the partner group step entirely — pricing for activities
        lives on the Activity Supplier vendor record instead (see below), not on the service.
      </Callout>

      <DocCard title="How to add an Activities service" icon={Activity}>
        <StepList>
          <Step number={1} title="Classification" where="Step 1 of 2">
            <FieldList>
              <FieldRow name="Service type" required type="select">Choose "Activities".</FieldRow>
              <FieldRow name="Activity group" type="select">
                Optional — pre-select a group from inventory so every activity row in step 2 defaults to it.
              </FieldRow>
            </FieldList>
          </Step>
          <Step number={2} title="Activities" where="Step 2 of 2">
            <FieldList>
              <FieldRow name="Group" required type="select">Pulled from Settings → Inventory → Activities, per row.</FieldRow>
              <FieldRow name="Name" required type="text">e.g. "Full-day Everest Base Camp trek".</FieldRow>
              <FieldRow name="Description" type="textarea">Optional.</FieldRow>
              <FieldRow name="Add another activity" type="repeatable">At least one row with a name and group is required to save.</FieldRow>
            </FieldList>
            <Callout tone="tip" title="Agent Pricing (optional)">
              Same agent picker as other service categories — toggle on an inventory agent or add one manually.
            </Callout>
          </Step>
        </StepList>
      </DocCard>

      <div className="grid sm:grid-cols-2 gap-4">
        <DocCard title="Editing an Activities service" icon={Pencil}>
          <p className="text-xs text-stone-500 leading-relaxed">
            Open the service from the Services list and click <strong>Edit</strong> — every activity row reopens pre-filled.
          </p>
        </DocCard>
        <DocCard title="Deleting an Activities service" icon={Trash2}>
          <p className="text-xs text-stone-500 leading-relaxed">
            Arm + confirm delete on the detail page, or select multiple from the list and use the bulk action bar.
          </p>
        </DocCard>
      </div>
    </DocSection>
  );
}