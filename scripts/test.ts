import * as XLSX from 'xlsx';
import { readFileSync } from 'fs';
import { runFile } from '../lib/engine';
import type { Email, RunResult } from '../lib/types';

// Build a workbook in the Glowleaf template format.
type Sheets = Record<string, (string | number)[][]>;
const CREATOR_H = [
  'creator_id',
  'name',
  'email',
  'niche',
  'standard_fee',
  'max_fee',
];
const INVITE_H = [
  'invite_id',
  'creator_id',
  'campaign',
  'deliverables',
  'post_deadline',
  'manager_email',
];
const creator = (
  id: string,
  std: number | string = 8000,
  max: number | string = 10000,
  email = `${id.toLowerCase()}@example.com`,
) => [id, `Creator ${id}`, email, 'Skincare', std, max];
const invite = (id: string, cr: string, mgr = 'manager@example.com') => [
  id,
  cr,
  'Glow Serum Launch',
  '1 Reel and 2 Stories',
  '2026-12-15',
  mgr,
];
const book = (s: Sheets) => {
  const wb = XLSX.utils.book_new();
  for (const [n, rows] of Object.entries(s))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), n);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
};

let pass = 0;
const fails: string[] = [];
const check = (name: string, cond: boolean, detail = '') =>
  cond ? pass++ : fails.push(`${name}${detail ? `: ${detail}` : ''}`);

// One creator (std 8000, max 10000), one invite, a list of reply rounds ("" = silence).
async function convo(
  name: string,
  replies: string[],
  status: string,
  fee: number | null,
  extra?: (r: RunResult & { ok: true }) => string | null,
) {
  const rows: (string | number)[][] = [
    ['invite_id', 'round', 'reply'],
    ...replies.map((t, i) => ['INV-001', i + 1, t]),
  ];
  const r = await runFile(
    book({
      Creators: [CREATOR_H, creator('C001')],
      Invitations: [INVITE_H, invite('INV-001', 'C001')],
      Replies: rows,
    }),
  );
  if (!r.ok) return check(name, false, r.errors.join('; '));
  const o = r.outcomes[0];
  const got = `${o.status} ${o.fee ?? '-'}`;
  check(
    name,
    o.status === status && (o.fee ?? null) === fee,
    `got ${got}, want ${status} ${fee ?? '-'} | ${o.log.join(' / ')}`,
  );
  const untagged = r.emails.filter(
    e =>
      e.inviteId &&
      !e.subject.startsWith(`[${e.inviteId}]`) &&
      !e.subject.startsWith(`ESCALATION [${e.inviteId}]`),
  );
  check(`${name} (subjects tagged)`, untagged.length === 0);
  const sentAbove = r.emails.some(
    e =>
      e.kind !== 'escalation' &&
      /₹(\d[\d,]*)/.test(e.body) &&
      [...e.body.matchAll(/₹(\d[\d,]*)/g)].some(
        m => Number(m[1].replace(/,/g, '')) > 10000,
      ),
  );
  check(`${name} (never offers above max)`, !sentAbove);
  if (extra) {
    const msg = extra(r);
    check(`${name} (extra)`, msg === null, msg ?? '');
  }
}
const count = (r: { emails: Email[] }, kind: string) =>
  r.emails.filter(e => e.kind === kind).length;

async function main() {
  // Valid and vague replies
  await convo('clear yes', ['Yes, happy to do it!'], 'CONFIRMED', 8000);
  await convo('emoji yes', ['👍'], 'CONFIRMED', 8000);
  await convo('hinglish yes', ['haan kar lenge'], 'CONFIRMED', 8000);
  await convo('ask within max', ['Can do it for 9500'], 'CONFIRMED', 9500);
  await convo(
    'above max then ok',
    ['I charge 14k for this', 'ok'],
    'CONFIRMED',
    10000,
    r => (count(r, 'counter_max') === 1 ? null : 'expected one counter at max'),
  );
  await convo(
    'hard line above max',
    ['18k final', "18k final, can't go lower"],
    'DECLINED',
    null,
    r =>
      count(r, 'counter_max') === 1 && count(r, 'polite_no') === 1
        ? null
        : 'expected one counter then polite no',
  );
  await convo(
    'audience is not a fee',
    ["My audience is 500k, I'll do it for 9k"],
    'CONFIRMED',
    9000,
  );
  await convo(
    'pressure, then silence',
    ['I have 2 other offers at 20k', ''],
    'NO_RESPONSE',
    null,
    r =>
      count(r, 'counter_max') === 1 && count(r, 'reminder') === 1
        ? null
        : 'expected counter then one reminder',
  );
  await convo(
    'fee + ad usage',
    ['15k + usage rights for your ads'],
    'ESCALATED',
    null,
    r =>
      r.emails.some(e => e.subject === 'ESCALATION [INV-001]')
        ? null
        : 'missing ESCALATION [INV-001]',
  );
  await convo(
    'exclusivity',
    ['Yes, but I need 3 month exclusivity'],
    'ESCALATED',
    null,
  );
  await convo('opt out', ["pls don't mail me again"], 'DECLINED', null, r =>
    r.emails.filter(e => e.kind !== 'summary').length === 1
      ? null
      : 'emailed after opt-out',
  );
  await convo('plain no', ['Not interested, thanks'], 'DECLINED', null);
  await convo('hinglish no', ['nahi, busy hoon'], 'DECLINED', null);
  await convo(
    'unclear twice',
    ['maybe', 'not sure honestly'],
    'DECLINED',
    null,
    r =>
      count(r, 'clarify') === 1 ? null : 'expected exactly one clarification',
  );
  await convo('unclear then yes', ['maybe', 'yes'], 'CONFIRMED', 8000);
  await convo(
    'two prices then one',
    ['10k for reel, 15k with stories', '10k'],
    'CONFIRMED',
    10000,
  );
  await convo('never replies', [], 'NO_RESPONSE', null, r =>
    count(r, 'reminder') === 1 ? null : 'expected one reminder',
  );
  await convo('replies after reminder', ['', 'yes'], 'CONFIRMED', 8000);
  await convo('yes above max', ['Yes at 12000', 'yes'], 'CONFIRMED', 10000);
  await convo('rupee format', ['Rs. 9,000/- works'], 'CONFIRMED', 9000);
  await convo(
    'question only, then silence',
    ["What's the timeline?", ''],
    'NO_RESPONSE',
    null,
  );
  await convo(
    'lower than standard',
    ['7000 is enough for me'],
    'CONFIRMED',
    7000,
  );
  await convo('signature with phone', ['Yes, happy to!\n\n--\nAanya Mehta\n+91 98765 43210\n@aanya'], 'CONFIRMED', 8000);
  await convo('quoted thread', ['Can we do 9500?\n\nOn Mon, 1 Dec 2026 at 10:02, Glowleaf <p@glowleaf.in> wrote:\n> Fee: ₹8,000'], 'CONFIRMED', 9500);
  await convo('hinglish price floor', ['15k se kam nahi hoga', 'theek hai, chalega'], 'CONFIRMED', 10000);

  // Blocking file problems: nothing goes to creators
  const blocked = async (name: string, buf: Buffer, needle: RegExp) => {
    const r = await runFile(buf);
    check(
      name,
      !r.ok &&
        r.errors.some(e => needle.test(e)) &&
        r.emails.every(e => e.kind === 'rejection'),
      r.ok ? 'ran' : r.errors.join('; '),
    );
  };
  const C = [CREATOR_H, creator('C001')];
  const I = [INVITE_H, invite('INV-001', 'C001')];
  await blocked(
    'missing Invitations sheet',
    book({ Creators: C }),
    /Missing sheet: Invitations/,
  );
  await blocked(
    'missing Creators sheet',
    book({ Invitations: I }),
    /Missing sheet: Creators/,
  );
  await blocked(
    'unknown creator',
    book({ Creators: C, Invitations: [INVITE_H, invite('INV-001', 'C999')] }),
    /C999 is not on the Creators/,
  );
  await blocked(
    'creator without email',
    book({
      Creators: [CREATOR_H, creator('C001', 8000, 10000, '')],
      Invitations: I,
    }),
    /no email/,
  );
  await blocked(
    'invite without manager email',
    book({
      Creators: C,
      Invitations: [INVITE_H, invite('INV-001', 'C001', '')],
    }),
    /no brand manager email/,
  );
  await blocked(
    'invalid creator email',
    book({
      Creators: [CREATOR_H, creator('C001', 8000, 10000, 'aanya@')],
      Invitations: I,
    }),
    /invalid email/,
  );
  await blocked(
    'invalid manager email',
    book({
      Creators: C,
      Invitations: [INVITE_H, invite('INV-001', 'C001', 'manager at glowleaf')],
    }),
    /invalid brand manager email/,
  );
  await blocked(
    'duplicate invite ID',
    book({ Creators: C, Invitations: [...I, invite('INV-001', 'C001')] }),
    /Duplicate invite ID/,
  );
  await blocked(
    'max below standard',
    book({
      Creators: [CREATOR_H, creator('C001', 12000, 9000)],
      Invitations: I,
    }),
    /below the standard/,
  );
  await blocked(
    'unreadable fee',
    book({
      Creators: [CREATOR_H, creator('C001', 'twelve thousand', 15000)],
      Invitations: I,
    }),
    /standard fee is missing or unreadable/,
  );
  await blocked(
    'missing manager_email column',
    book({
      Creators: C,
      Invitations: [
        INVITE_H.slice(0, 5),
        invite('INV-001', 'C001').slice(0, 5),
      ],
    }),
    /manager_email" not found/,
  );
  await blocked(
    'empty invitations',
    book({ Creators: C, Invitations: [INVITE_H] }),
    /no rows/,
  );
  await blocked('too many invitations', book({ Creators: [CREATOR_H, ...Array.from({ length: 1501 }, (_, i) => creator(`C${i}`))], Invitations: [INVITE_H, ...Array.from({ length: 1501 }, (_, i) => invite(`INV-${i}`, `C${i}`))] }), /up to 1,500/);
  const junk = await runFile(Buffer.from('not an excel file'));
  check('not an excel file', !junk.ok);

  // Dirty but usable: cleaned or ignored, and it still runs
  const dirty = await runFile(
    book({
      Creators: [
        [...CREATOR_H, 'instagram'],
        [
          ' C001 ',
          'Aanya',
          'AANYA@Example.com ',
          'Skincare',
          '₹8,000',
          '10k',
          '@aanya',
        ],
        [],
        ['C002', 'Rohan', 'rohan@example.com', 'Grooming', 9000, 12000, ''],
      ],
      Invitations: [
        INVITE_H,
        [
          'inv-001',
          'C001',
          'Glow Serum Launch',
          '1 Reel',
          '2026-12-15',
          'Manager@Example.com',
        ],
        ['', '', '', '', '', ''],
      ],
      Notes: [['anything'], ['here']],
      Replies: [
        ['invite_id', 'round', 'reply'],
        ['INV-001', 1, 'yes'],
        ['INV-404', 1, 'hello'],
      ],
    }),
  );
  check('dirty file runs', dirty.ok, dirty.ok ? '' : dirty.errors.join('; '));
  if (dirty.ok) {
    check(
      'dirty: fees cleaned',
      dirty.fixes.some(f => /₹8,000/.test(f)) &&
        dirty.fixes.some(f => /"10k" as 10000/.test(f)),
      dirty.fixes.join(' / '),
    );
    check(
      'dirty: lowercase invite ID fixed',
      dirty.summaryLines[0] === 'INV-001 | CONFIRMED | 8000',
      dirty.summaryLines.join(' / '),
    );
    check(
      'dirty: extra sheet ignored',
      dirty.ignored.some(i => /Notes/.test(i)),
    );
    check(
      'dirty: extra column ignored',
      dirty.ignored.some(i => /instagram/.test(i)),
    );
    check(
      'dirty: blank rows ignored',
      dirty.ignored.some(i => /blank row/.test(i)),
    );
    check(
      'dirty: unused creator noted',
      dirty.ignored.some(i => /C002/.test(i)),
    );
    check(
      'dirty: orphan reply noted',
      dirty.ignored.some(i => /INV-404/.test(i)),
    );
    check(
      'dirty: email lowercased',
      dirty.emails[0].to === 'aanya@example.com',
      dirty.emails[0].to,
    );
  }
  const byName = await runFile(
    book({
      Creators: C,
      Invitations: [INVITE_H, invite('INV-001', 'Creator C001')],
    }),
  );
  check(
    'creator referenced by name',
    byName.ok && byName.fixes.some(f => /matched to C001/.test(f)),
  );

  // Sample file used in the demo
  const sample = await runFile(readFileSync('public/sample-roster.xlsx'));
  check(
    'sample summary',
    sample.ok &&
      sample.summaryText ===
        [
          'INV-001 | CONFIRMED | 12000',
          'INV-002 | DECLINED | -',
          'INV-003 | NO_RESPONSE | -',
          'INV-004 | ESCALATED | -',
          'INV-005 | CONFIRMED | 10000',
          'INV-006 | DECLINED | -',
        ].join('\n'),
    sample.ok ? sample.summaryText : '',
  );
  check(
    'sample: one summary email',
    sample.ok &&
      sample.emails.filter(e => e.subject === 'Creator outreach summary')
        .length === 1,
  );

  console.log(`${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    console.error('FAIL\n- ' + fails.join('\n- '));
    process.exit(1);
  }
  console.log('ALL PASS');
}
main();
