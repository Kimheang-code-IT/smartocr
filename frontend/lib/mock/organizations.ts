import type { SubscriptionStatus } from "@/lib/billing";
import { SAMPLE_TODAY, DAY_MS } from "@/lib/mock/sample-time";
import type { Id, User, UserRole } from "@/lib/types";

/**
 * The sample customers. Every name is invented and every address ends in
 * `.example`, which can't receive mail. One row here gives a workspace its
 * people (below), documents (generate.ts) and invoices (billing.ts).
 */

export type SampleOrganization = {
  id: Id;
  name: string;
  /** Days ago the workspace was created. */
  age: number;
  planId: "plan-demo" | "plan-pro" | "plan-team";
  subscription: SubscriptionStatus;
  documents: number;
  suspended?: boolean;
  domain: string;
  /** "Name|position|role"; the first one is the owner. */
  people: string[];
};

/** Open to the SmartOCR team accounts (`@smartocr.local`). */
export const TEAM_WORKSPACES = [
  { id: "ws-demo", name: "Personal workspace", age: 370, planId: "plan-demo", subscription: "active" },
  { id: "smartocr-team", name: "SmartOCR Team", age: 290, planId: "plan-team", subscription: "active" },
  { id: "thesis-prod", name: "Operations", age: 215, planId: "plan-pro", subscription: "active" },
] as const satisfies readonly Pick<SampleOrganization, "id" | "name" | "age" | "planId" | "subscription">[];

export const ORGANIZATIONS: SampleOrganization[] = [
  {
    id: "ws-angkor-logistics", name: "Angkor Freight & Logistics", age: 260, planId: "plan-team", subscription: "active",
    documents: 24, domain: "angkor-freight.example",
    people: ["Sreymom Keo|Finance Director|owner", "Visal Heng|Customs Officer|member", "Channary Ouk|Accountant|member", "Rithy Sam|Warehouse Lead|member", "Bopha Lay|Auditor|viewer"],
  },
  {
    id: "ws-lotus-clinic", name: "Lotus Family Clinic", age: 205, planId: "plan-pro", subscription: "active",
    documents: 18, domain: "lotus-clinic.example",
    people: ["Dalin Chea|Clinic Manager|owner", "Piseth Nou|Records Clerk|member", "Maly Tep|Receptionist|viewer"],
  },
  {
    id: "ws-mekong-rice", name: "Mekong Rice Millers", age: 150, planId: "plan-demo", subscription: "active",
    documents: 12, domain: "mekong-rice.example",
    people: ["Bunthoeun Ros|General Manager|owner", "Sothea Im|Bookkeeper|member", "Kanha Yim|Sales Assistant|member"],
  },
  {
    id: "ws-sovann-law", name: "Sovann & Partners Law", age: 240, planId: "plan-team", subscription: "active",
    documents: 22, domain: "sovann-law.example",
    people: ["Monika Sovann|Managing Partner|owner", "Daniel Reyes|Senior Associate|member", "Leakhena Mao|Paralegal|member", "Vichet Long|Legal Assistant|viewer"],
  },
  {
    id: "ws-riverside-hotel", name: "Riverside Boutique Hotel", age: 175, planId: "plan-pro", subscription: "active",
    documents: 16, domain: "riverside-hotel.example",
    people: ["Claire Martin|Owner|owner", "Sambath Kong|Finance Officer|member", "Raksmey Duong|Front Office|member"],
  },
  {
    id: "ws-battambang-school", name: "Battambang Community School", age: 120, planId: "plan-demo", subscription: "active",
    documents: 14, domain: "bb-school.example",
    people: ["Samnang Prak|Principal|owner", "Theary Hun|Registrar|member", "Kosal Meas|Teacher|viewer"],
  },
  {
    id: "ws-chhouk-finance", name: "Chhouk Microfinance", age: 195, planId: "plan-team", subscription: "past_due",
    documents: 20, domain: "chhouk-finance.example",
    people: ["Veasna Chhim|Operations Director|owner", "Pheakdey Sok|Loan Officer|member", "Sokunthea Va|Loan Officer|member", "Arun Patel|Risk Analyst|member"],
  },
  {
    id: "ws-kampot-traders", name: "Kampot Spice Traders", age: 165, planId: "plan-pro", subscription: "canceled",
    documents: 11, domain: "kampot-spice.example",
    people: ["Narith Seng|Founder|owner", "Lina Phan|Export Coordinator|member"],
  },
  {
    id: "ws-temple-tours", name: "Temple Trail Tours", age: 9, planId: "plan-pro", subscription: "trialing",
    documents: 10, domain: "temple-trail.example",
    people: ["Sophea Kim|Tour Director|owner", "James Porter|Reservations|member", "Rachana Pov|Bookkeeper|member"],
  },
  {
    id: "ws-coast-cargo", name: "Coast Cargo Services", age: 140, planId: "plan-demo", subscription: "active",
    documents: 10, suspended: true, domain: "coast-cargo.example",
    people: ["Rotha Chan|Branch Manager|owner", "Makara Eng|Dispatcher|member"],
  },
];

/** More SmartOCR team accounts, next to the ones in fixtures.ts. */
const TEAM_PEOPLE = [
  "Rina Sok|Support Lead|member", "Panha Vong|Backend Engineer|member", "Sreynich Tan|QA Engineer|member",
  "Mealea Chhay|Product Designer|member", "Borey Lim|Customer Success|member", "Emily Carter|Research Advisor|viewer",
  "Ratha Nhem|Data Annotator|member", "Sovanna Kea|Data Annotator|member", "Thida Un|Office Manager|viewer",
  "Vannak Oeur|Contract Developer|member",
];

const emailName = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, ".");

function person(row: string, index: number, id: Id, email: string, joined: number, disabled: boolean): User {
  const [name, position, role] = row.split("|");
  // Most people were here this week; every seventh hasn't opened their invitation.
  const invited = index % 7 === 6;
  const lastSeen = disabled ? Math.min(40 + index, joined - 1) : 1 + ((index * 5) % 13);
  const at = (daysAgo: number, minutes: number) => new Date(SAMPLE_TODAY - daysAgo * DAY_MS + minutes * 60_000).toISOString();
  return {
    id,
    name,
    email,
    role: role as UserRole,
    position,
    createdAt: at(joined, 480 + ((index * 37) % 420)),
    lastLoginAt: invited && !disabled ? null : at(Math.min(lastSeen, joined), 500 + ((index * 53) % 500)),
    emailVerified: !invited,
    ...(disabled ? { disabled: true } : {}),
  };
}

/** Customer account → the workspace it belongs to. */
export const HOME_WORKSPACE = new Map<Id, Id>();

const CUSTOMERS: User[] = ORGANIZATIONS.flatMap((org, o) =>
  org.people.map((row, i) => {
    const id = `u-${org.id.slice(3)}-${i + 1}`;
    HOME_WORKSPACE.set(id, org.id);
    const joined = i === 0 ? org.age : Math.max(1, org.age - 4 - i * 6);
    return person(row, o * 3 + i, id, `${emailName(row.split("|")[0])}@${org.domain}`, joined, !!org.suspended);
  }),
);

/** People besides the accounts written out in fixtures.ts. Dates as in fixtures. */
export const SAMPLE_PEOPLE: User[] = [
  ...TEAM_PEOPLE.map((row, i): User => {
    const user = person(row, i, `u-team-${i + 1}`, `${emailName(row.split("|")[0])}@smartocr.local`, 200 - i * 17, i === 9);
    // Support staff can open the admin portal but not change platform roles.
    return i === 0 ? { ...user, platformRole: "admin" } : user;
  }),
  ...CUSTOMERS,
];
