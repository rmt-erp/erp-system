// app/(dashboard)/settings/audit-log/lib/humanize.ts

import { AuditActionType, AuditLog } from "@/app/types/audit-log";

/**
 * Turns "tourLeaderCost", "tour_leader_cost", or "TourLeaderCost"
 * into "Tour Leader Cost" so non-technical users can read it.
 */
export function humanizeKey(key: string): string {
  if (!key) return "";

  const ACRONYMS = new Set(["id", "ip", "url", "pdf", "vat", "pan", "gst"]);

  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2") // camelCase -> camel Case
    .replace(/[_-]+/g, " ") // snake_case / kebab-case -> spaced
    .trim();

  return spaced
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (ACRONYMS.has(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

function isDateLike(value: unknown): value is string {
  return typeof value === "string" && ISO_DATE_RE.test(value);
}

/** Formats a raw field value into something a non-technical user can read. */
export function formatValue(value: unknown): string {
  if (value === undefined) return "—";
  if (value === null) return "Empty";
  if (typeof value === "boolean") return value ? "Yes" : "No";

  if (isDateLike(value)) {
    return new Date(value).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }

  if (typeof value === "number") return value.toLocaleString();
  if (typeof value === "string") return value.trim() === "" ? "Empty" : value;

  if (Array.isArray(value)) {
    if (value.length === 0) return "None";
    return value.map((v) => formatValue(v)).join(", ");
  }

  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return "None";
    return entries
      .map(([k, v]) => `${humanizeKey(k)}: ${formatValue(v)}`)
      .join(" · ");
  }

  return String(value);
}

const ACTION_VERBS: Record<AuditActionType, string> = {
  [AuditActionType.CREATE]: "created",
  [AuditActionType.UPDATE]: "updated",
  [AuditActionType.DELETE]: "deleted",
  [AuditActionType.EXPORT]: "exported",
  [AuditActionType.APPROVE]: "approved",
  [AuditActionType.REJECT]: "rejected",
};

export function getActionVerb(action: AuditActionType): string {
  return ACTION_VERBS[action] ?? action.toLowerCase();
}

export interface FieldChange {
  key: string;
  label: string;
  before: unknown;
  after: unknown;
  changed: boolean;
}

/** Flat, human-readable diff between the before/after snapshots of a record. */
export function diffFields(
  before: Record<string, any> | null,
  after: Record<string, any> | null,
): FieldChange[] {
  // Internal/system fields that add noise for a non-technical reader.
  const IGNORE = new Set(["id", "createdAt", "updatedAt", "__typename"]);

  const keys = new Set([
    ...Object.keys(before ?? {}),
    ...Object.keys(after ?? {}),
  ]);

  return Array.from(keys)
    .filter((key) => !IGNORE.has(key))
    .map((key) => {
      const b = before?.[key];
      const a = after?.[key];
      return {
        key,
        label: humanizeKey(key),
        before: b,
        after: a,
        changed: JSON.stringify(b) !== JSON.stringify(a),
      };
    })
    .sort((x, y) => x.label.localeCompare(y.label));
}

function actorName(log: AuditLog): string {
  return (
    log.userName?.trim() ||
    (log.userId ? `User ${log.userId.slice(0, 8)}` : "Someone")
  );
}

function shortEntityId(log: AuditLog): string {
  return log.entityId ? `#${log.entityId.slice(0, 8)}` : "";
}

/** One-line headline, e.g. "Ruler updated Tour Leader Cost #8f3a21" */
export function buildHeadline(log: AuditLog): string {
  const who = actorName(log);
  const verb = getActionVerb(log.actionType);
  const entity = humanizeKey(log.entityType);
  const id = shortEntityId(log);
  return `${who} ${verb} ${entity}${id ? ` ${id}` : ""}`;
}

/** Secondary detail line shown under the headline, e.g. "Updated 3 fields: Price, Discount, Room Type" */
export function buildDetailLine(log: AuditLog): string {
  switch (log.actionType) {
    case AuditActionType.CREATE:
      return "New record created";
    case AuditActionType.DELETE:
      return "Record permanently deleted";
    case AuditActionType.EXPORT:
      return "Data exported";
    case AuditActionType.APPROVE:
      return "Marked as approved";
    case AuditActionType.REJECT:
      return "Marked as rejected";
    case AuditActionType.UPDATE:
    default: {
      const changed = diffFields(log.beforeState, log.afterState).filter(
        (f) => f.changed,
      );
      if (changed.length === 0) return "No field changes recorded";
      const names = changed.slice(0, 3).map((f) => f.label);
      const extra = changed.length - names.length;
      return `Updated ${changed.length} field${changed.length > 1 ? "s" : ""}: ${names.join(", ")}${
        extra > 0 ? ` +${extra} more` : ""
      }`;
    }
  }
}

/** Full sentence for the drawer header, e.g. "Ruler updated Tour Leader Cost #8f3a21 on Jul 8, 2026, 4:32 PM." */
export function buildFullSentence(log: AuditLog): string {
  const when = new Date(log.createdAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return `${buildHeadline(log)} on ${when}.`;
}