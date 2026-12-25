import { RUNTIME } from "@/lib/config/runtime";
import { SAMPLE_TICKETS } from "@/lib/mock/tickets";

/** Support requests logged by staff (Admin › Support). */

export type TicketStatus = "open" | "pending" | "resolved";
export type TicketPriority = "low" | "normal" | "high";
export type Ticket = {
  id: string;
  subject: string;
  requesterEmail: string;
  priority: TicketPriority;
  status: TicketStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export const TICKETS_KEY = "smartocr.admin.support.tickets.v1";

/** The examples are only shown without an API. */
export const SEED_TICKETS: Ticket[] = RUNTIME.mode === "mock" ? SAMPLE_TICKETS : [];
