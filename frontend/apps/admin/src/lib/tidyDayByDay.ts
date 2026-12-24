/**
 * "Day by Day Itinerary": deleting a day's text in the editor leaves blank paragraphs behind (`<p>&nbsp;</p>`), a
 * different number each time, so the gaps between day titles came out uneven. This drops those leftovers from the
 * HTML that is rendered. The editor's own content is not touched.
 *
 * Keep in step with backend .../itinerary/utils/tidy-day-by-day.util.ts (same rules for the downloaded PDF).
 */
export function tidyDayByDayHtml(html: string): string {
  if (!html || !html.includes('chn-dd') || typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');

  // Blank paragraphs inside a day block, or left between two day blocks.
  doc.body.querySelectorAll('.chn-dd p, .chn-overview > p').forEach((p) => {
    if (!p.textContent?.trim() && !p.querySelector('img')) p.remove();
  });

  // Wrappers that are now empty. A single empty column is kept so the other one stays on its own side.
  doc.body.querySelectorAll('.chn-dd-cols, .chn-dd-body').forEach((el) => {
    if (!el.textContent?.trim() && !el.querySelector('img')) el.remove();
  });

  return doc.body.innerHTML;
}