import type { FieldChange } from '../entities/vendor-change-log.entity';

/**
 * Fields that should never appear in a change log entry.
 * Includes both camelCase (TypeORM output) and snake_case variants.
 */
const IGNORED_FIELDS = new Set([
  'id',
  'createdAt', 'created_at',
  'updatedAt', 'updated_at',
  'deletedAt', 'deleted_at',
  // Relation objects (FK id columns are already captured separately)
  'category',
  'financialPolicy',
]);

/**
 * Recursively sort object keys for stable JSON serialisation.
 * Prevents false positives when key insertion order differs between
 * the old and new snapshot.
 */
function sortKeys(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(sortKeys);
  if (val !== null && typeof val === 'object') {
    return Object.fromEntries(
      Object.keys(val as object)
        .sort()
        .map((k) => [k, sortKeys((val as any)[k])]),
    );
  }
  return val;
}

function serialize(val: unknown): string {
  if (val === null || val === undefined) return String(val);
  if (typeof val !== 'object') return String(val);
  return JSON.stringify(sortKeys(val));
}

/**
 * Deep-compare two vendor snapshots and return every top-level field
 * that changed.  Returns [] when objects are identical (ignoring
 * IGNORED_FIELDS).
 */
export function compareEntities(
  oldObj: Record<string, any>,
  newObj: Record<string, any>,
): FieldChange[] {
  const allKeys = new Set([
    ...Object.keys(oldObj),
    ...Object.keys(newObj),
  ]);

  const changes: FieldChange[] = [];

  for (const key of allKeys) {
    if (IGNORED_FIELDS.has(key)) continue;

    const oldVal = oldObj[key] ?? null;
    const newVal = newObj[key] ?? null;

    if (serialize(oldVal) !== serialize(newVal)) {
      changes.push({ field: key, oldValue: oldVal, newValue: newVal });
    }
  }

  return changes;
}

/**
 * Strip relation objects and TypeORM internals from a vendor entity so
 * the snapshot can be stored as plain JSONB without circular references.
 */
export function sanitizeVendorSnapshot(
  vendor: Record<string, any>,
): Record<string, any> {
  const snapshot: Record<string, any> = {};
  for (const [key, value] of Object.entries(vendor)) {
    if (key === 'category' || key === 'financialPolicy') continue;
    if (key.startsWith('__')) continue; // TypeORM internal metadata
    snapshot[key] = value;
  }
  return snapshot;
}