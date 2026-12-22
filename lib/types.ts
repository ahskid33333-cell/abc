import type { EventStatus } from "./state";

export interface EventDTO {
  id: string;
  name: string;
  description: string;
  welcome_message: string;
  organiser_id: string;
  registration_open_at: string;
  registration_close_at: string;
  submission_deadline: string;
  delivery_at: string;
  timezone: string;
  status: EventStatus;
  identity_reveal_enabled: boolean;
  min_participants: number;
  max_message_length: number;
  assignments_generated_at: string | null;
  assignments_locked_at: string | null;
  released_at: string | null;
  delivered_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvitationDTO {
  id: string;
  event_id: string;
  token: string;
  link_path: string;
  invited_email: string | null;
  created_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  uses: number;
  state: "ACTIVE" | "EXPIRED" | "REVOKED";
}

export interface AdminParticipantDTO {
  id: string;
  name: string;
  email: string;
  status: "INVITED" | "REGISTERED" | "WITHDRAWN";
  submission_status: "NOT_APPLICABLE" | "NOT_ASSIGNED" | "NOT_STARTED" | "DRAFT" | "SUBMITTED";
  submitted_at: string | null;
  has_letter: boolean;
  letter_read: boolean;
  letter_read_at: string | null;
}

export interface AdminCountsDTO {
  registered: number;
  invited: number;
  withdrawn: number;
  submitted: number;
  draft: number;
  not_started: number;
  letters_delivered: number;
  letters_read: number;
  recipients_assigned: number;
  missing_letters: number;
  pending_letters: number;
}

export interface NotificationRowDTO {
  id: string;
  kind: string;
  status: string;
  error: string | null;
  created_at: string;
  participant_name: string | null;
}

export interface GenerationDTO {
  id: string;
  run_number: number;
  kind: string;
  participant_count: number;
  status: string;
  failure_reason: string | null;
  created_at: string;
}

export interface AdminEventView {
  event: EventDTO;
  counts: AdminCountsDTO;
  participants: AdminParticipantDTO[];
  invitations: InvitationDTO[];
  generations: GenerationDTO[];
  notifications: NotificationRowDTO[];
  pending_recovery: boolean;
}

export interface ParticipantViewDTO {
  event: {
    id: string;
    name: string;
    description: string;
    welcome_message: string;
    timezone: string;
    status: EventStatus;
    registration_open_at: string;
    registration_close_at: string;
    submission_deadline: string;
    delivery_at: string;
    identity_reveal_enabled: boolean;
    max_message_length: number;
  };
  participant: { id: string; name: string; email: string };
  assignment: { has_assignment: true; recipient_name: string; recipient_first_name: string; assigned_at: string } | null;
  message: {
    status: "NOT_STARTED" | "DRAFT" | "SUBMITTED";
    content: string;
    submitted_at: string | null;
    updated_at: string | null;
    locked: boolean;
    deadline: string;
    max_length: number;
  };
  receiving: { will_receive: boolean; letter_available: boolean; delivered_at: string | null; read_at: string | null };
}

export interface MyEventDTO {
  id: string;
  name: string;
  description: string;
  status: EventStatus;
  timezone: string;
  registration_close_at: string;
  submission_deadline: string;
  delivery_at: string;
  identity_reveal_enabled: boolean;
  is_organiser: boolean;
  participant_status: string;
  assignment_ready: boolean;
  message_status: string;
  letter_available: boolean;
  letter_read: boolean;
}

export interface OrganiserEventListItem extends EventDTO {
  registered_count: number;
  invited_count: number;
  submitted_count: number;
}

export interface LetterDTO {
  id: string;
  content: string;
  delivered_at: string;
  read_at: string | null;
  event_name: string;
  delivery_at: string;
}

export interface RevealDTO {
  event_name: string;
  completed_at: string | null;
  pairs: { giver_name: string; recipient_name: string }[];
  my_sender_name: string | null;
}
