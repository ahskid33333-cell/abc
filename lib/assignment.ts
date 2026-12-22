import { randomInt } from "node:crypto";

export interface ParticipantRef {
  id: string;
  name?: string;
}

export interface AssignmentPair {
  giver_id: string;
  recipient_id: string;
}

/** Fisher–Yates shuffle using a cryptographically secure random source. */
export function secureShuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Validates an assignment set: same participants, each gives once, each receives
 * once, nobody gives to themselves, and every giver/receiver is a known id.
 */
export function validateAssignmentSet(
  participants: readonly ParticipantRef[],
  pairs: readonly AssignmentPair[]
): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const ids = new Set(participants.map((p) => p.id));
  const givers = new Set<string>();
  const recipients = new Set<string>();

  if (participants.length < 3) errors.push("TOO_FEW_PARTICIPANTS");
  if (pairs.length !== participants.length) errors.push("COUNT_MISMATCH");

  for (const pair of pairs) {
    if (!ids.has(pair.giver_id)) errors.push("UNKNOWN_GIVER");
    if (!ids.has(pair.recipient_id)) errors.push("UNKNOWN_RECIPIENT");
    if (pair.giver_id === pair.recipient_id) errors.push("SELF_ASSIGNMENT");
    if (givers.has(pair.giver_id)) errors.push("DUPLICATE_GIVER");
    if (recipients.has(pair.recipient_id)) errors.push("DUPLICATE_RECIPIENT");
    givers.add(pair.giver_id);
    recipients.add(pair.recipient_id);
  }

  if (pairs.length === participants.length) {
    for (const id of ids) {
      if (!givers.has(id)) errors.push("MISSING_GIVER");
      if (!recipients.has(id)) errors.push("MISSING_RECIPIENT");
    }
  }
  return { ok: errors.length === 0, errors: Array.from(new Set(errors)) };
}

/**
 * Generates a uniformly random derangement (permutation with no fixed points)
 * via rejection sampling on a cryptographically secure shuffle. Falls back to a
 * guaranteed-valid cyclic rotation if rejection sampling is unlucky.
 */
export function generateDerangement<T extends ParticipantRef>(
  participants: readonly T[],
  opts?: { maxAttempts?: number; randomIntFn?: (min: number, max: number) => number }
): AssignmentPair[] {
  const n = participants.length;
  if (n < 2) throw new Error("TOO_FEW_PARTICIPANTS");
  if (new Set(participants.map((p) => p.id)).size !== n) throw new Error("DUPLICATE_PARTICIPANT_ID");

  const ri = opts?.randomIntFn || randomInt;
  const maxAttempts = opts?.maxAttempts ?? 1000;

  const shuffle = <U,>(items: readonly U[]): U[] => {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = ri(0, i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const order = shuffle(participants);
    if (order.every((p, i) => p.id !== participants[i].id)) {
      // order[i] is the recipient of participants[i]
      const pairs = participants.map((giver, i) => ({
        giver_id: giver.id,
        recipient_id: order[i].id,
      }));
      if (validateAssignmentSet(participants, pairs).ok) return pairs;
    }
  }

  // Guaranteed-valid fallback: cyclic offset rotation of a secure shuffle.
  const shuffled = shuffle(participants);
  const offset = 1 + ri(0, Math.max(1, n - 1)) % (n - 1);
  const rotated = shuffled.slice(offset).concat(shuffled.slice(0, offset));
  const pairs = participants.map((giver, i) => ({ giver_id: giver.id, recipient_id: rotated[i].id }));
  const check = validateAssignmentSet(participants, pairs);
  if (!check.ok) throw new Error("ASSIGNMENT_ENGINE_FAILED");
  return pairs;
}

/** Reveal helper: finds the recipient assigned to a given giver. */
export function recipientFor(pairs: readonly AssignmentPair[], giverId: string): string | undefined {
  return pairs.find((p) => p.giver_id === giverId)?.recipient_id;
}
