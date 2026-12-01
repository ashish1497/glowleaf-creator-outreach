export type Creator = {
  id: string;
  name: string;
  email: string;
  niche: string;
  standardFee: number;
  maxFee: number;
};

export type Invitation = {
  inviteId: string;
  creatorId: string;
  campaign: string;
  product: string;
  deliverables: string;
  deadline: string;
  managerEmail: string;
};

export type Reply = { inviteId: string; round: number; text: string };

export type Roster = {
  creators: Creator[];
  invitations: Invitation[];
  replies: Reply[];
};

export type Email = {
  inviteId: string | null;
  to: string;
  subject: string;
  body: string;
  kind:
    | "invite"
    | "reminder"
    | "clarify"
    | "counter_max"
    | "confirm"
    | "polite_no"
    | "holding"
    | "escalation"
    | "summary"
    | "rejection";
};

export type Status = "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";

export type Outcome = {
  inviteId: string;
  creatorId: string;
  creatorName: string;
  status: Status;
  fee: number | null;
  reason: string;
  log: string[];
  thread: ThreadEvent[];
  creatorEmail: string;
  standardFee: number;
  maxFee: number;
};

export type ThreadEvent = {
  from: "glowleaf" | "creator" | "manager" | "system";
  kind: string;
  text: string;
  subject?: string;
  read?: string; // how the system read a creator reply
};

export type Intent =
  | "accept"
  | "counter"
  | "decline"
  | "unclear"
  | "optout"
  | "extra_terms";

export type Classification = {
  intent: Intent;
  fee: number | null;
  extras: string[];
  source: "llm" | "rules";
};

export type RunResult =
  | {
      ok: false;
      errors: string[];
      emails: Email[];
      sentToCreators: 0;
      fixes: string[];
      ignored: string[];
    }
  | {
      ok: true;
      errors: [];
      outcomes: Outcome[];
      emails: Email[];
      summaryLines: string[];
      summaryText: string;
      fixes: string[];
      ignored: string[];
    };
