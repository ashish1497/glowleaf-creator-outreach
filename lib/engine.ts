import { classify } from './classify';
import { parseWorkbook, type ParsedWorkbook } from './parse';
import type {
  Classification,
  Creator,
  Email,
  Invitation,
  Outcome,
  Reply,
  RunResult,
  ThreadEvent,
} from './types';
import { validate } from './validate';

export const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const tag = (id: string) => `[${id}]`;
// Run up to 12 invites at once; stop calling the AI after 40s so a run always
// finishes inside the 60s serverless limit (rules take over, never a crash).
const CONCURRENCY = 12;
const AI_BUDGET_MS = 40_000;


export function findCreator(
  creators: Creator[],
  ref: string,
): Creator | undefined {
  const r = ref.trim().toLowerCase();
  return (
    creators.find(c => c.id.toLowerCase() === r) ??
    creators.find(c => c.name.toLowerCase() === r)
  );
}

function brief(inv: Invitation) {
  return [
    inv.campaign && `Campaign: ${inv.campaign}`,
    inv.product && `Product: ${inv.product}`,
    inv.deliverables && `Deliverables: ${inv.deliverables}`,
    inv.deadline && `Posting deadline: ${inv.deadline}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function describe(cl: Classification): string {
  const fee = cl.fee !== null ? ` ${inr(cl.fee)}` : '';
  switch (cl.intent) {
    case 'accept':
      return `Yes${fee ? ` at${fee}` : ''}`;
    case 'counter':
      return `Asks${fee}`;
    case 'decline':
      return 'No';
    case 'optout':
      return 'Do not email again';
    case 'extra_terms':
      return `Asks for ${cl.extras.join(' and ') || 'extra terms'}`;
    default:
      return 'Unclear';
  }
}

// Runs one invitation through the negotiation rules. Replies are consumed in
// round order; running out of replies while waiting means "no reply".
export async function negotiate(
  inv: Invitation,
  c: Creator,
  replies: Reply[],
  emails: Email[],
  aiDeadline = Infinity,
): Promise<Outcome> {
  const log: string[] = [];
  const thread: ThreadEvent[] = [];
  const send = (
    e: Omit<Email, 'inviteId'>,
    from: ThreadEvent['from'] = 'glowleaf',
  ) => {
    emails.push({ inviteId: inv.inviteId, ...e });
    thread.push({ from, kind: e.kind, subject: e.subject, text: e.body });
    log.push(`sent ${e.kind} to ${e.to}`);
  };
  const toCreator = (kind: Email['kind'], subject: string, body: string) =>
    send({
      kind,
      to: c.email,
      subject: `${tag(inv.inviteId)} ${subject}`,
      body: `Hi ${c.name || 'there'},\n\n${body}\n\nThanks,\nGlowleaf Partnerships`,
    });
  const done = (
    status: Outcome['status'],
    fee: number | null,
    reason: string,
  ): Outcome => {
    log.push(`${status}: ${reason}`);
    return {
      inviteId: inv.inviteId,
      creatorId: c.id,
      creatorName: c.name,
      creatorEmail: c.email,
      standardFee: c.standardFee,
      maxFee: c.maxFee,
      status,
      fee,
      reason,
      log,
      thread,
    };
  };

  let offered = c.standardFee;
  let maxCountered = false;
  let clarified = false;
  let reminded = false;
  let replied = false;

  toCreator(
    'invite',
    `Collaboration with Glowleaf: ${inv.campaign || inv.product || 'new campaign'}`,
    `We'd love to work with you on our next campaign.\n\n${brief(inv)}\n\nFee: ${inr(offered)}\n\nPlease reply with a clear yes to confirm at this fee, or tell us what works for you.`,
  );

  const queue = [...replies].sort((a, b) => a.round - b.round);
  while (true) {
    const reply = queue.shift();
    if (!reply || !reply.text.trim()) {
      if (!reminded) {
        reminded = true;
        thread.push({ from: 'system', kind: 'wait', text: 'No reply.' });
        toCreator(
          'reminder',
          'Reminder: Glowleaf collaboration',
          `Just following up on our offer of ${inr(offered)} for ${inv.campaign || 'our campaign'}. Could you let us know if you're in?`,
        );
        continue;
      }
      thread.push({
        from: 'system',
        kind: 'wait',
        text: 'Still no reply after the reminder. Not contacted again.',
      });
      return done(
        'NO_RESPONSE',
        null,
        replied
          ? `Went quiet after our last email. One reminder sent, no reply.`
          : 'Never replied. One reminder sent, no reply.',
      );
    }
    replied = true;
    const cl = await classify(reply.text, offered, Date.now() < aiDeadline);
    thread.push({
      from: 'creator',
      kind: 'reply',
      text: reply.text,
      read: `${describe(cl)} (${cl.source === 'llm' ? 'AI' : 'rules'})`,
    });
    log.push(
      `reply round ${reply.round} (${cl.source}): ${cl.intent}${cl.fee ? ` ${cl.fee}` : ''}${cl.extras.length ? ` extras=${cl.extras.join('+')}` : ''}`,
    );

    switch (cl.intent) {
      case 'optout':
        return done(
          'DECLINED',
          null,
          'Asked not to be emailed again. No further emails sent.',
        );
      case 'decline':
        return done('DECLINED', null, 'Said no.');
      case 'extra_terms': {
        const what = cl.extras.length
          ? cl.extras.join(' and ')
          : 'terms not in the brief';
        send(
          {
            kind: 'escalation',
            to: inv.managerEmail,
            subject: `ESCALATION ${tag(inv.inviteId)}`,
            body: `Creator: ${c.name} (${c.id}, ${c.email})\nCampaign: ${inv.campaign}\n\nThe creator asked for ${what}. The brief does not cover this, so nothing has been agreed or refused. This needs your decision.\n\nCurrent offer: ${inr(offered)} (approved maximum ${inr(c.maxFee)}).${cl.fee ? `\nFee they mentioned: ${inr(cl.fee)}.` : ''}\n\nTheir reply:\n"${reply.text}"`,
          },
          'manager',
        );
        toCreator(
          'holding',
          'Re: Glowleaf collaboration',
          `Thanks for your reply. Our brand manager will get back to you on ${what}.`,
        );
        return done(
          'ESCALATED',
          null,
          `Asked for ${what}. Sent to the brand manager to decide.`,
        );
      }
      case 'accept':
      case 'counter': {
        const ask = cl.fee ?? (cl.intent === 'accept' ? offered : null);
        if (ask === null) {
          if (!clarified) {
            clarified = true;
            toCreator(
              'clarify',
              'Quick question',
              `Could you confirm the fee you're asking for? Our offer is ${inr(offered)}.`,
            );
            continue;
          }
          return done(
            'DECLINED',
            null,
            'Still unclear after one clarification, treated as a no.',
          );
        }
        if (ask <= c.maxFee) {
          const how =
            cl.intent === 'accept' && ask === offered
              ? `Said yes to ${inr(ask)}.`
              : `Asked ${inr(ask)}, within the ${inr(c.maxFee)} limit, so agreed.`;
          toCreator(
            'confirm',
            'Confirmed: Glowleaf collaboration',
            `Confirmed at ${inr(ask)}.\n\n${brief(inv)}`,
          );
          return done('CONFIRMED', ask, how);
        }
        if (!maxCountered) {
          maxCountered = true;
          offered = c.maxFee;
          toCreator(
            'counter_max',
            'Re: fee',
            `Thanks for coming back to us. The most we can offer for this campaign is ${inr(c.maxFee)}. Please reply with a clear yes if that works.`,
          );
          continue;
        }
        toCreator(
          'polite_no',
          'Re: fee',
          `Thank you for considering it. ${inr(c.maxFee)} is the most we can do, so we'll have to pass this time. We hope to work together soon.`,
        );
        return done(
          'DECLINED',
          null,
          `Asked ${inr(ask)} after our one offer at the ${inr(c.maxFee)} limit. Politely declined.`,
        );
      }
      default:
        if (!clarified) {
          clarified = true;
          toCreator(
            'clarify',
            'Quick question',
            `Just to be sure: are you in for ${inr(offered)}? A simple yes or no is perfect.`,
          );
          continue;
        }
        return done(
          'DECLINED',
          null,
          'Still unclear after one clarification, treated as a no.',
        );
    }
  }
}

export async function runWorkbook(p: ParsedWorkbook): Promise<RunResult> {
  const fixes = [...p.fixes];
  const ignored = [...p.ignored];
  // Invitations may name a creator by ID or by name; resolve to the ID.
  const invitations = p.invitations.map(i => {
    const c = findCreator(p.creators, i.creatorId);
    if (c && c.id !== i.creatorId)
      fixes.push(`${i.inviteId}: creator "${i.creatorId}" matched to ${c.id}.`);
    return { ...i, creatorId: c?.id ?? i.creatorId };
  });
  const errors = validate({ ...p, invitations });
  if (errors.length) {
    const managers = [
      ...new Set(
        invitations
          .map(i => i.managerEmail)
          .filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
      ),
    ];
    const emails: Email[] = managers.map(to => ({
      inviteId: null,
      to,
      kind: 'rejection',
      subject: 'Creator outreach not started: problems in the uploaded file',
      body: `Nothing has been sent to any creator. Please fix these and upload again:\n\n${errors.map(e => `- ${e}`).join('\n')}`,
    }));
    return { ok: false, errors, emails, sentToCreators: 0, fixes, ignored };
  }

  const used = new Set(invitations.map(i => i.creatorId));
  const idle = p.creators.filter(c => !used.has(c.id)).map(c => c.id);
  if (idle.length)
    ignored.push(
      `Creators with no invitation in this campaign: ${idle.join(', ')}.`,
    );
  const inviteIds = new Set(invitations.map(i => i.inviteId));
  const orphan = [
    ...new Set(
      p.replies.filter(r => !inviteIds.has(r.inviteId)).map(r => r.inviteId),
    ),
  ];
  if (orphan.length)
    ignored.push(`Replies for unknown invites skipped: ${orphan.join(', ')}.`);

  // Group replies once, then negotiate invites concurrently (bounded) so AI
  // calls overlap. Each invite keeps its own outbox so email order stays stable.
  const repliesBy = new Map<string, Reply[]>();
  for (const r of p.replies) (repliesBy.get(r.inviteId) ?? repliesBy.set(r.inviteId, []).get(r.inviteId)!).push(r);
  const creatorBy = new Map(p.creators.map(c => [c.id.toLowerCase(), c]));
  const deadline = Date.now() + AI_BUDGET_MS;
  const perInvite: Email[][] = invitations.map(() => []);
  const outcomes: Outcome[] = new Array(invitations.length);
  let next = 0;
  const worker = async () => {
    while (next < invitations.length) {
      const i = next++;
      const inv = invitations[i];
      const c = creatorBy.get(inv.creatorId.toLowerCase())!;
      outcomes[i] = await negotiate(inv, c, repliesBy.get(inv.inviteId) ?? [], perInvite[i], deadline);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, invitations.length) }, worker));
  const emails: Email[] = perInvite.flat();

  const line = (o: Outcome) =>
    `${o.inviteId} | ${o.status} | ${o.status === 'CONFIRMED' && o.fee !== null ? o.fee : '-'}`;
  const summaryLines = outcomes.map(line);
  const managers = [...new Set(invitations.map(i => i.managerEmail))];
  for (const m of managers) {
    const mine = outcomes.filter(
      o => invitations.find(i => i.inviteId === o.inviteId)?.managerEmail === m,
    );
    emails.push({
      inviteId: null,
      to: m,
      kind: 'summary',
      subject: 'Creator outreach summary',
      body: mine.map(line).join('\n'),
    });
  }
  return {
    ok: true,
    errors: [],
    outcomes,
    emails,
    summaryLines,
    summaryText: summaryLines.join('\n'),
    fixes,
    ignored,
  };
}

export async function runFile(
  buf: ArrayBuffer | Buffer,
  extraReplies: Reply[] = [],
): Promise<RunResult> {
  let p: ParsedWorkbook;
  try {
    p = parseWorkbook(buf);
  } catch {
    return {
      ok: false,
      errors: ['The file could not be read as an Excel workbook (.xlsx).'],
      emails: [],
      sentToCreators: 0,
      fixes: [],
      ignored: [],
    };
  }
  if (extraReplies.length) {
    const norm = extraReplies.map(r => ({
      ...r,
      inviteId: r.inviteId.toUpperCase(),
    }));
    const ids = new Set(norm.map(r => r.inviteId));
    p.replies = [...p.replies.filter(r => !ids.has(r.inviteId)), ...norm];
  }
  return runWorkbook(p);
}
