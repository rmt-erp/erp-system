import * as cheerio from 'cheerio';

/**
 * "Day by Day Itinerary": deleting a day's text in the editor leaves blank paragraphs behind (`<p>&nbsp;</p>`), a
 * different number each time, so the gaps between day titles came out uneven. This drops those leftovers from the
 * HTML that is rendered. The saved body is not touched.
 *
 * Keep in step with frontend src/lib/tidyDayByDay.ts (same rules for the live preview).
 */
export function tidyDayByDayHtml(html: string): string {
  if (!html || !html.includes('chn-dd')) return html;
  const $ = cheerio.load(html, null, false);
  const isBlank = (el: any) => !$(el).text().trim() && !$(el).find('img').length;

  // Blank paragraphs inside a day block, or left between two day blocks.
  $('.chn-dd p, .chn-overview > p').each((_, el) => {
    if (isBlank(el)) $(el).remove();
  });

  // Wrappers that are now empty. A single empty column is kept so the other one stays on its own side.
  $('.chn-dd-cols, .chn-dd-body').each((_, el) => {
    if (isBlank(el)) $(el).remove();
  });

  return $.html();
}