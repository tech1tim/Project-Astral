// Offline calendar, tasks, and habit tracker store -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/44

export interface CalendarEvent {
  id: string;
  title: string;
  startsAt: number;
  endsAt: number;
  rrule?: string;          // iCal recurrence rule
  location?: string;
  notes?: string;
  linkedDocumentId?: string;
}

export interface Task {
  id: string;
  title: string;
  dueAt?: number;
  priority: "low" | "medium" | "high";
  tags: string[];
  projectId?: string;
  subtaskIds: string[];
  completedAt?: number;
}

export interface Habit {
  id: string;
  name: string;
  checkmarks: number[];    // unix days checked off
  streak: number;
  createdAt: number;
}

const DATABASE_NAME = "project-astral-calendar";
export const DATABASE_VERSION = 1;

// TODO see issue #44 -- implement IndexedDB-backed events / tasks / habits
// stores, ICS import/export, CalDAV sync (when online), Web Notifications
// reminders, and links into the existing Knowledge Engine documents.

export async function listEvents(): Promise<CalendarEvent[]> {
  // TODO see issue #44
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
