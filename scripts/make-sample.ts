import * as XLSX from 'xlsx';
import { writeFileSync } from 'fs';

const creators = [
  {
    creator_id: 'C001',
    name: 'Aanya Mehta',
    email: 'aanya@example.com',
    niche: 'Skincare',
    standard_fee: 12000,
    max_fee: 15000,
  },
  {
    creator_id: 'C002',
    name: 'Rohan Iyer',
    email: 'rohan@example.com',
    niche: 'Grooming',
    standard_fee: 10000,
    max_fee: 13000,
  },
  {
    creator_id: 'C003',
    name: 'Sara Khan',
    email: 'sara@example.com',
    niche: 'Beauty',
    standard_fee: 9000,
    max_fee: 11000,
  },
  {
    creator_id: 'C004',
    name: 'Dev Patel',
    email: 'dev@example.com',
    niche: 'Wellness',
    standard_fee: 15000,
    max_fee: 18000,
  },
  {
    creator_id: 'C005',
    name: 'Meera Rao',
    email: 'meera@example.com',
    niche: 'Skincare',
    standard_fee: 8000,
    max_fee: 10000,
  },
  {
    creator_id: 'C006',
    name: 'Kabir Shah',
    email: 'kabir@example.com',
    niche: 'Lifestyle',
    standard_fee: 11000,
    max_fee: 12000,
  },
];
const inv = (id: string, cr: string) => ({
  invite_id: id,
  creator_id: cr,
  campaign: 'Glow Serum Launch',
  deliverables: '1 Reel and 2 Stories',
  post_deadline: '2026-12-15',
  manager_email: 'manager@example.com',
});
const invitations = [
  inv('INV-001', 'C001'),
  inv('INV-002', 'C002'),
  inv('INV-003', 'C003'),
  inv('INV-004', 'C004'),
  inv('INV-005', 'C005'),
  inv('INV-006', 'C006'),
];
const replies = [
  {
    invite_id: 'INV-001',
    round: 1,
    reply: 'Love the product! Yes, happy to do it for 12000.',
  },
  {
    invite_id: 'INV-002',
    round: 1,
    reply: 'Not interested right now, thanks.',
  },
  {
    invite_id: 'INV-004',
    round: 1,
    reply:
      "Happy to, but I'd need exclusivity for 3 months and the fee is 16000.",
  },
  {
    invite_id: 'INV-005',
    round: 1,
    reply: 'My audience is 400k, I charge 14000 minimum.',
  },
  { invite_id: 'INV-005', round: 2, reply: 'Okay fine, 10000 works. Yes.' },
  { invite_id: 'INV-006', round: 1, reply: 'hmm maybe, let me see' },
  { invite_id: 'INV-006', round: 2, reply: 'not sure honestly' },
];

const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  wb,
  XLSX.utils.json_to_sheet(creators),
  'Creators',
);
XLSX.utils.book_append_sheet(
  wb,
  XLSX.utils.json_to_sheet(invitations),
  'Invitations',
);
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(replies), 'Replies');
writeFileSync(
  'public/sample-roster.xlsx',
  XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }),
);

// broken file: unknown creator, missing manager email, creator with no email
const bad = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  bad,
  XLSX.utils.json_to_sheet([{ ...creators[0], email: '' }, creators[1]]),
  'Creators',
);
XLSX.utils.book_append_sheet(
  bad,
  XLSX.utils.json_to_sheet([
    inv('INV-001', 'C001'),
    inv('INV-002', 'C999'),
    { ...inv('INV-003', 'C002'), manager_email: '' },
  ]),
  'Invitations',
);
writeFileSync(
  'samples/bad-roster.xlsx',
  XLSX.write(bad, { type: 'buffer', bookType: 'xlsx' }),
);

const noSheet = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  noSheet,
  XLSX.utils.json_to_sheet(creators),
  'Creators',
);
writeFileSync(
  'samples/missing-sheet.xlsx',
  XLSX.write(noSheet, { type: 'buffer', bookType: 'xlsx' }),
);
console.log('samples written');

// Test-cases workbook: vague, messy and edge-case replies, in the template format.
const cases: [string, string, number, number, string[]][] = [
  ['C101', 'Ira Sen', 8000, 10000, ['👍']],
  ['C102', 'Arjun Das', 8000, 10000, ['haan kar lenge']],
  [
    'C103',
    'Nisha Gill',
    8000,
    10000,
    ["My audience is 500k, I'll do it for 9k"],
  ],
  [
    'C104',
    'Vikram Rao',
    8000,
    10000,
    ['18k final', "18k final, can't go lower"],
  ],
  ['C105', 'Tara Bose', 8000, 10000, ['15k + usage rights for your ads']],
  ['C106', 'Neel Joshi', 8000, 10000, ["pls don't mail me again"]],
  ['C107', 'Zoya Ali', 8000, 10000, ['10k for reel, 15k with stories', '10k']],
  ['C108', 'Kunal Jain', 8000, 10000, ['', 'yes']],
  ['C109', 'Riya Kapoor', 8000, 10000, ['I have 2 other offers at 20k']],
  ['C110', 'Om Prakash', 8000, 10000, ['nahi, busy hoon']],
  ['C111', 'Esha Menon', 8000, 10000, ["What's the timeline?", 'maybe']],
  ['C112', 'Farhan Q', 8000, 10000, ['Yes at 12000', 'ok']],
];
const tc = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  tc,
  XLSX.utils.json_to_sheet(
    cases.map(([id, name, s, m]) => ({
      creator_id: id,
      name,
      email: `${name.split(' ')[0].toLowerCase()}@example.com`,
      niche: 'Skincare',
      standard_fee: s,
      max_fee: m,
    })),
  ),
  'Creators',
);
XLSX.utils.book_append_sheet(
  tc,
  XLSX.utils.json_to_sheet(
    cases.map(([id], i) => ({
      invite_id: `INV-${String(i + 101).padStart(3, '0')}`,
      creator_id: id,
      campaign: 'Glow Serum Launch',
      deliverables: '1 Reel and 2 Stories',
      post_deadline: '2026-12-15',
      manager_email: 'manager@example.com',
    })),
  ),
  'Invitations',
);
XLSX.utils.book_append_sheet(
  tc,
  XLSX.utils.json_to_sheet(
    cases.flatMap(([, , , , rs], i) =>
      rs.map((reply, j) => ({
        invite_id: `INV-${String(i + 101).padStart(3, '0')}`,
        round: j + 1,
        reply,
      })),
    ),
  ),
  'Replies',
);
writeFileSync(
  'public/test-cases.xlsx',
  XLSX.write(tc, { type: 'buffer', bookType: 'xlsx' }),
);
writeFileSync(
  'public/broken-roster.xlsx',
  XLSX.write(bad, { type: 'buffer', bookType: 'xlsx' }),
);
