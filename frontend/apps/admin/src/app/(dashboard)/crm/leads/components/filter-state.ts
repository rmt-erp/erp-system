import { LeadSource, LeadStatus, LeadTemperature } from '../../../../types/lead';

export interface LeadFiltersState {
  temperatures: LeadTemperature[];
  statuses: LeadStatus[];
  sources: LeadSource[];
  assignedTo: 'all' | 'me' | 'unassigned' | string; // string = a specific user id
  followUp: 'all' | 'overdue' | 'today' | 'this_week' | 'no_followup';
  search: string;
}

export const DEFAULT_LEAD_FILTERS: LeadFiltersState = {
  temperatures: [],
  statuses: [],
  sources: [],
  assignedTo: 'all',
  followUp: 'all',
  search: '',
};

export function hasActiveFilters(f: LeadFiltersState): boolean {
  return (
    f.temperatures.length > 0 ||
    f.statuses.length > 0 ||
    f.sources.length > 0 ||
    f.assignedTo !== 'all' ||
    f.followUp !== 'all' ||
    f.search.trim().length > 0
  );
}

/** Converts sidebar filter state into query params the leads API understands. */
export function toLeadQuery(f: LeadFiltersState, currentUserId?: string) {
  const query: Record<string, any> = {};

  if (f.temperatures.length) query.temperatures = f.temperatures.join(',');
  if (f.statuses.length) query.statuses = f.statuses.join(',');
  if (f.sources.length) query.sources = f.sources.join(',');

  if (f.assignedTo === 'me' && currentUserId) query.assignedTo = currentUserId;
  else if (f.assignedTo === 'unassigned') query.unassigned = true;
  else if (f.assignedTo !== 'all') query.assignedTo = f.assignedTo;

  if (f.followUp !== 'all') query.followUp = f.followUp;
  if (f.search.trim()) query.search = f.search.trim();

  return query;
}