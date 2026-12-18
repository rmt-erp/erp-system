/**
 * "Generated Itinerary" on the Edit PDF page: the last SAVED body of each itinerary type, kept so the office can
 * switch back to it later. Stored in one nullable jsonb column (`pdf_saved_versions`) on itineraries and bookings:
 *   { current?: 'full' | 'short' | 'office', full?: '<html>', short?: '<html>', office?: '<html>' }
 * `current` is the type the body in `pdf_body_html` was last saved as.
 */
export type PdfVersionLevel = 'full' | 'short' | 'office';

export const PDF_VERSION_LEVELS: PdfVersionLevel[] = ['full', 'short', 'office'];

export interface PdfSavedVersionsColumn {
  current?: PdfVersionLevel;
  full?: string;
  short?: string;
  office?: string;
}

/** The column value after saving `html` as the `level` version. */
export function withSavedPdfVersion(
  existing: PdfSavedVersionsColumn | null | undefined,
  level: PdfVersionLevel,
  html: string,
): PdfSavedVersionsColumn {
  return { ...(existing ?? {}), [level]: html, current: level };
}

/** What the Edit PDF page's document returns for the dropdown. */
export function pdfSavedVersionsView(existing: PdfSavedVersionsColumn | null | undefined): {
  savedVersions: { full?: string; short?: string; office?: string };
  currentVersion: PdfVersionLevel | null;
} {
  const savedVersions: { full?: string; short?: string; office?: string } = {};
  for (const level of PDF_VERSION_LEVELS) {
    const html = existing?.[level];
    if (typeof html === 'string' && html) savedVersions[level] = html;
  }
  return { savedVersions, currentVersion: existing?.current ?? null };
}