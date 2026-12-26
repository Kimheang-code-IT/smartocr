import { sampleDate } from "@/lib/mock/sample-time";
import type { Ticket, TicketPriority, TicketStatus } from "@/lib/tickets";

/** Example support tickets, from the sample customers. Days are "ago". */

const ROWS: [subject: string, email: string, TicketPriority, TicketStatus, opened: number, updated: number, notes: string][] = [
  ["Latest payment was declined twice", "veasna.chhim@chhouk-finance.example", "high", "pending", 3, 1, "Asked the customer to check the card with their bank. The invoice is still open."],
  ["Khmer table columns come out in the wrong order", "visal.heng@angkor-freight.example", "high", "open", 2, 1, "Customs forms with merged header cells. Waiting for a sample they're allowed to share."],
  ["How do I invite an accountant with view-only access?", "sophea.kim@temple-trail.example", "low", "resolved", 6, 5, "Explained the Viewer role."],
  ["PDF rejected: password protected", "piseth.nou@lotus-clinic.example", "normal", "resolved", 9, 8, "They removed the password and uploaded it again."],
  ["Account suspended, please review", "rotha.chan@coast-cargo.example", "high", "pending", 12, 4, "Told them what we need to reactivate the workspace."],
  ["Request for a yearly invoice", "monika.sovann@sovann-law.example", "normal", "open", 4, 3, "Yearly billing isn't available yet. Passed on to the team."],
  ["Receipt photos fail when taken at night", "sambath.kong@riverside-hotel.example", "normal", "open", 5, 2, "Suggested better light and the pre-processing option."],
  ["Can I get my data after canceling?", "narith.seng@kampot-spice.example", "normal", "resolved", 21, 19, "Explained Settings > Privacy & Data > Export."],
  ["API returns 429 in the evening", "rithy.sam@angkor-freight.example", "normal", "resolved", 17, 15, "Their script retried without waiting. Recommended a pause between requests."],
  ["Student names split into two fields", "theary.hun@bb-school.example", "low", "pending", 8, 6, "Asked which form version they use."],
  ["Wrong total on an invoice with a discount", "channary.ouk@angkor-freight.example", "normal", "resolved", 26, 24, "Showed how to correct and save the field."],
  ["Move documents between two workspaces", "claire.martin@riverside-hotel.example", "low", "open", 7, 7, "Not possible today. Logged as a feature request."],
  ["Didn't receive the invitation", "rachana.pov@temple-trail.example", "normal", "resolved", 8, 7, "The account is ready; they can sign in with their work email."],
  ["Question about the Team plan limits", "bunthoeun.ros@mekong-rice.example", "low", "resolved", 33, 31, "Sent the plan comparison."],
];

export const SAMPLE_TICKETS: Ticket[] = ROWS.map(([subject, requesterEmail, priority, status, opened, updated, notes], i) => ({
  id: `t-sample-${i + 1}`,
  subject,
  requesterEmail,
  priority,
  status,
  notes,
  createdAt: sampleDate(opened, 130 + i * 41),
  updatedAt: sampleDate(updated, 400 + i * 41),
}));
