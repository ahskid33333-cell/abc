/**
 * Event lifecycle state machine.
 *
 * DRAFT → REGISTRATION_OPEN → REGISTRATION_CLOSED → ASSIGNED → MESSAGE_SUBMISSION
 *       → READY_FOR_DELIVERY → DELIVERED → COMPLETED
 * Any non-terminal state can move to CANCELLED.
 */
export const EVENT_STATUSES = [
  "DRAFT",
  "REGISTRATION_OPEN",
  "REGISTRATION_CLOSED",
  "ASSIGNED",
  "MESSAGE_SUBMISSION",
  "READY_FOR_DELIVERY",
  "DELIVERED",
  "COMPLETED",
  "CANCELLED",
] as const;

export type EventStatus = (typeof EVENT_STATUSES)[number];

export const TRANSITIONS: Record<EventStatus, EventStatus[]> = {
  DRAFT: ["REGISTRATION_OPEN", "CANCELLED"],
  REGISTRATION_OPEN: ["REGISTRATION_CLOSED", "DRAFT", "CANCELLED"],
  REGISTRATION_CLOSED: ["REGISTRATION_OPEN", "ASSIGNED", "CANCELLED"],
  ASSIGNED: ["MESSAGE_SUBMISSION", "CANCELLED"],
  MESSAGE_SUBMISSION: ["READY_FOR_DELIVERY", "ASSIGNED", "CANCELLED"],
  READY_FOR_DELIVERY: ["DELIVERED", "MESSAGE_SUBMISSION", "CANCELLED"],
  DELIVERED: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

/** Transitions the system may perform automatically (time-based or delivery job). */
export const SYSTEM_TRANSITIONS: Record<EventStatus, EventStatus[]> = {
  DRAFT: ["REGISTRATION_OPEN"],
  REGISTRATION_OPEN: ["REGISTRATION_CLOSED"],
  REGISTRATION_CLOSED: [],
  ASSIGNED: [],
  MESSAGE_SUBMISSION: ["READY_FOR_DELIVERY"],
  READY_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransition(from: EventStatus, to: EventStatus): boolean {
  return (TRANSITIONS[from] || []).includes(to);
}

export function canSystemTransition(from: EventStatus, to: EventStatus): boolean {
  return (SYSTEM_TRANSITIONS[from] || []).includes(to);
}

export const STATUS_LABELS: Record<EventStatus, string> = {
  DRAFT: "Draft",
  REGISTRATION_OPEN: "Registration open",
  REGISTRATION_CLOSED: "Registration closed",
  ASSIGNED: "Names drawn",
  MESSAGE_SUBMISSION: "Letters in progress",
  READY_FOR_DELIVERY: "Ready to deliver",
  DELIVERED: "Letters delivered",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const STATUS_DESCRIPTIONS: Record<EventStatus, string> = {
  DRAFT: "Not visible to anyone yet. Registration hasn't opened.",
  REGISTRATION_OPEN: "Friends can join with the invitation link.",
  REGISTRATION_CLOSED: "Registration is closed. You can now draw names.",
  ASSIGNED: "Everyone has a recipient. Letters haven't been written yet.",
  MESSAGE_SUBMISSION: "People are writing their letters.",
  READY_FOR_DELIVERY: "The deadline has passed. Letters are waiting to be delivered.",
  DELIVERED: "Letters have arrived in everyone's dashboard.",
  COMPLETED: "This event is finished.",
  CANCELLED: "This event was cancelled.",
};

export function isTerminal(status: EventStatus): boolean {
  return status === "COMPLETED" || status === "CANCELLED";
}

export function isCancelled(status: EventStatus): boolean {
  return status === "CANCELLED";
}
