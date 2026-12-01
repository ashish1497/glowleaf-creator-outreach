import * as XLSX from 'xlsx';
import type { Creator, Invitation, Reply } from './types';

// Headers are matched forgivingly: lowercase, strip non-alphanumerics, then exact
// match on a candidate first, substring match second.
const norm = (s: unknown) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

type Row = Record<string, unknown>;
type FieldSpec = {
  field: string;
  label: string;
  candidates: string[];
  avoid?: string[];
};

const CREATOR_FIELDS: FieldSpec[] = [
  { field: 'id', label: 'creator_id', candidates: ['creatorid', 'id'] },
  {
    field: 'name',
    label: 'name',
    candidates: ['name', 'creatorname', 'fullname'],
  },
  {
    field: 'email',
    label: 'email',
    candidates: ['email', 'creatoremail', 'emailid', 'mail'],
  },
  { field: 'niche', label: 'niche', candidates: ['niche', 'category'] },
  {
    field: 'standard',
    label: 'standard_fee',
    candidates: ['standardfee', 'standard', 'fee', 'rate'],
    avoid: ['max'],
  },
  {
    field: 'max',
    label: 'max_fee',
    candidates: ['maxfee', 'maximumfee', 'approvedmax', 'maximum', 'max'],
  },
];
const INVITE_FIELDS: FieldSpec[] = [
  {
    field: 'inviteId',
    label: 'invite_id',
    candidates: ['inviteid', 'invitationid', 'invite'],
    avoid: ['email'],
  },
  {
    field: 'creatorId',
    label: 'creator_id',
    candidates: ['creatorid', 'creator'],
    avoid: ['email', 'name'],
  },
  {
    field: 'campaign',
    label: 'campaign',
    candidates: ['campaign', 'campaignname'],
  },
  { field: 'product', label: 'product', candidates: ['product'] },
  {
    field: 'deliverables',
    label: 'deliverables',
    candidates: ['deliverables', 'deliverable', 'expected'],
  },
  {
    field: 'deadline',
    label: 'post_deadline',
    candidates: ['postdeadline', 'postingdeadline', 'deadline', 'postby'],
  },
  {
    field: 'managerEmail',
    label: 'manager_email',
    candidates: ['manageremail', 'brandmanageremail', 'reportto', 'manager'],
  },
];
const REPLY_FIELDS: FieldSpec[] = [
  { field: 'inviteId', label: 'invite_id', candidates: ['inviteid', 'invite'] },
  { field: 'round', label: 'round', candidates: ['round', 'order', 'seq'] },
  {
    field: 'text',
    label: 'reply',
    candidates: ['reply', 'replytext', 'text', 'message', 'response'],
  },
];

function mapColumns(headers: string[], specs: FieldSpec[]) {
  const map: Record<string, string> = {};
  const used = new Set<string>();
  for (const s of specs) {
    let hit = s.candidates
      .map(c => headers.find(h => !used.has(h) && norm(h) === c))
      .find(Boolean);
    if (!hit)
      hit = s.candidates
        .map(c =>
          headers.find(
            h =>
              !used.has(h) &&
              norm(h).includes(c) &&
              !(s.avoid ?? []).some(a => norm(h).includes(a)),
          ),
        )
        .find(Boolean);
    if (hit) {
      map[s.field] = hit;
      used.add(hit);
    }
  }
  const extra = headers.filter(
    h => !used.has(h) && !/^__EMPTY/.test(h) && h.trim(),
  );
  return { map, extra };
}

function cell(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date)
    return new Date(v.getTime() + 12 * 3600e3).toISOString().slice(0, 10);
  return String(v).replace(/ /g, ' ').trim();
}

// "₹12,000", "12k", "1.2L", " 12000 ", "Rs. 12000/-" → number. NaN when unreadable.
export function toNumber(v: string): number {
  if (!v) return NaN;
  const s = v.toLowerCase().replace(/[₹,\s]|rs\.?|inr|\/-/g, '');
  const m = s.match(/^(\d+(?:\.\d+)?)(k|l|lakh|lac)?$/);
  if (!m) return NaN;
  const n = parseFloat(m[1]);
  if (m[2] === 'k') return Math.round(n * 1000);
  if (m[2]) return Math.round(n * 100000);
  return n;
}

export type ParsedWorkbook = {
  sheetNames: string[];
  creatorsSheet: string | null;
  invitationsSheet: string | null;
  creators: Creator[];
  invitations: Invitation[];
  replies: Reply[];
  missingColumns: string[];
  fixes: string[];
  ignored: string[];
};

function findSheet(
  names: string[],
  words: string[],
  taken: (string | null)[] = [],
): string | null {
  for (const w of words) {
    const hit = names.find(n => !taken.includes(n) && norm(n).includes(w));
    if (hit) return hit;
  }
  return null;
}

export function parseWorkbook(buf: ArrayBuffer | Buffer): ParsedWorkbook {
  const wb = XLSX.read(buf, { type: 'buffer', cellDates: true });
  return parseSheets(wb);
}

export function parseSheets(wb: XLSX.WorkBook): ParsedWorkbook {
  const names = wb.SheetNames;
  const fixes: string[] = [];
  const ignored: string[] = [];
  const missingColumns: string[] = [];

  const creatorsSheet = findSheet(names, ['creator', 'roster', 'influencer']);
  const invitationsSheet = findSheet(
    names,
    ['invitation', 'invite'],
    [creatorsSheet],
  );
  const repliesSheet = findSheet(
    names,
    ['repl', 'response', 'inbox'],
    [creatorsSheet, invitationsSheet],
  );
  for (const n of names)
    if (![creatorsSheet, invitationsSheet, repliesSheet].includes(n))
      ignored.push(`Sheet "${n}" is not used.`);

  const read = (
    name: string | null,
    specs: FieldSpec[],
    required: string[],
  ) => {
    if (!name) return [] as { row: number; v: Record<string, string> }[];
    const ws = wb.Sheets[name];
    const raw = XLSX.utils.sheet_to_json<Row>(ws, { defval: '', raw: true });
    const headers = (
      XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: '' })[0] ?? []
    ).map(h => String(h));
    const { map, extra } = mapColumns(headers, specs);
    for (const f of required)
      if (!map[f])
        missingColumns.push(
          `${name}: column "${specs.find(s => s.field === f)!.label}" not found.`,
        );
    if (extra.length)
      ignored.push(
        `${name}: extra column${extra.length > 1 ? 's' : ''} ${extra.map(e => `"${e}"`).join(', ')} not used.`,
      );
    const out: { row: number; v: Record<string, string> }[] = [];
    let blanks = 0;
    raw.forEach((r, i) => {
      const v: Record<string, string> = {};
      for (const s of specs) {
        const col = map[s.field];
        const rawVal = col ? r[col] : '';
        const c = cell(rawVal);
        if (
          col &&
          typeof rawVal === 'string' &&
          rawVal !== c &&
          rawVal.trim() === c &&
          c
        )
          fixes.push(`${name} row ${i + 2}: trimmed spaces in ${s.label}.`);
        v[s.field] = c;
      }
      if (Object.values(v).every(x => !x)) blanks++;
      else out.push({ row: i + 2, v });
    });
    if (blanks)
      ignored.push(
        `${name}: ${blanks} blank row${blanks > 1 ? 's' : ''} skipped.`,
      );
    return out;
  };

  const fee = (sheet: string, row: number, label: string, s: string) => {
    const n = toNumber(s);
    if (Number.isFinite(n) && s !== String(n))
      fixes.push(`${sheet} row ${row}: read ${label} "${s}" as ${n}.`);
    return n;
  };

  const creators: Creator[] = read(creatorsSheet, CREATOR_FIELDS, [
    'id',
    'email',
    'standard',
    'max',
  ]).map(({ row, v }) => {
    const email = v.email.toLowerCase();
    if (email !== v.email)
      fixes.push(`${creatorsSheet} row ${row}: lowercased email ${v.email}.`);
    return {
      id: v.id,
      name: v.name,
      email,
      niche: v.niche,
      standardFee: fee(creatorsSheet!, row, 'standard_fee', v.standard),
      maxFee: fee(creatorsSheet!, row, 'max_fee', v.max),
    };
  });

  const invitations: Invitation[] = read(invitationsSheet, INVITE_FIELDS, [
    'inviteId',
    'creatorId',
    'managerEmail',
  ]).map(({ row, v }) => {
    const managerEmail = v.managerEmail.toLowerCase();
    if (managerEmail !== v.managerEmail)
      fixes.push(`${invitationsSheet} row ${row}: lowercased manager email.`);
    const inviteId = v.inviteId.toUpperCase();
    if (inviteId !== v.inviteId)
      fixes.push(
        `${invitationsSheet} row ${row}: invite ID "${v.inviteId}" read as ${inviteId}.`,
      );
    return {
      inviteId,
      creatorId: v.creatorId,
      campaign: v.campaign,
      product: v.product,
      deliverables: v.deliverables,
      deadline: v.deadline,
      managerEmail,
    };
  });

  const replies: Reply[] = read(repliesSheet, REPLY_FIELDS, [])
    .map(({ v }) => ({
      inviteId: v.inviteId.toUpperCase(),
      round: Number(v.round) || 1,
      text: v.text,
    }))
    .filter(r => r.inviteId);

  return {
    sheetNames: names,
    creatorsSheet,
    invitationsSheet,
    creators,
    invitations,
    replies,
    missingColumns,
    fixes,
    ignored,
  };
}
