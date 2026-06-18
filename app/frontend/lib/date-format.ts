import { format, isValid, parse } from "date-fns";

const API_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DISPLAY_DATE_PATTERN = /^\d{2}-\d{2}-\d{4}$/;

function parseDateInput(value: string | Date | null | undefined): Date | null {
  if (!value) return null;

  if (value instanceof Date) {
    return isValid(value) ? value : null;
  }

  const trimmed = value.trim();
  if (!trimmed) return null;

  if (API_DATE_PATTERN.test(trimmed)) {
    const parsed = parse(trimmed, "yyyy-MM-dd", new Date());
    return isValid(parsed) ? parsed : null;
  }

  if (DISPLAY_DATE_PATTERN.test(trimmed)) {
    const parsed = parse(trimmed, "dd-MM-yyyy", new Date());
    return isValid(parsed) ? parsed : null;
  }

  const native = new Date(trimmed);
  return isValid(native) ? native : null;
}

export function formatDateForDisplay(value: string | Date | null | undefined): string {
  const parsed = parseDateInput(value);
  if (!parsed) return "";
  return format(parsed, "dd-MM-yyyy");
}

export function formatDateForApi(value: string | Date | null | undefined): string {
  const parsed = parseDateInput(value);
  if (!parsed) return "";
  return format(parsed, "yyyy-MM-dd");
}

export function formatDateForAPI(value: string | Date | null | undefined): string {
  return formatDateForApi(value);
}

export function isValidDateInput(value: string | Date | null | undefined): boolean {
  return parseDateInput(value) !== null;
}
