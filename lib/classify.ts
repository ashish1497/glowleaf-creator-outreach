import type { Classification, Intent } from './types';

// Numbers that describe reach, not money: "500k followers", "audience of 2L", "1M views".
const REACH =
  /(\d[\d,.]*\s*(k|m|mn|l|lakh|lakhs|million)?\+?\s*(followers|follower|subs|subscribers|views|fans|people|reach|audience|likes))|((audience|followers|following|reach|community)\s*(size)?\s*(of|is|are|:|=)?\s*(around|about|over|nearly)?\s*\d[\d,.]*\s*(k|m|mn|l|lakh|lakhs|million)?\+?)/gi;

// Extract money amounts: 15000, 15,000, ₹15k, 1.5L, Rs 12,500/-
export function extractFees(text: string): number[] {
  const clean = text.replace(REACH, ' ');
  const out: number[] = [];
  const re =
    /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(k|thousand|l|lakh|lakhs|lac)?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    let n = parseFloat(m[1].replace(/,/g, ''));
    const unit = (m[2] || '').toLowerCase();
    if (unit === 'k' || unit === 'thousand') n *= 1000;
    else if (unit) n *= 100000;
    if (n >= 500) out.push(Math.round(n)); // skip "3 reels", "2 offers", "30 days"
  }
  return [...new Set(out)];
}

const OPTOUT =
  /unsubscribe|stop (e-?mailing|mailing|messaging|contacting|sending)|(don'?t|do not|dont|never) (e-?mail|mail|contact|message|write to|reach out)|remove me|take me off|no more (e-?mails|emails|mails|messages)|mat (bhejo|bhejna)|leave me alone|marking (this|you) as spam/;
const EXTRA = [
  { re: /exclusiv/, label: 'exclusivity' },
  {
    re: /usage rights?|reuse|re-use|whitelist|paid ads?|in (your )?ads|for (your )?ads|ad rights|boost(ing)?|repurpose|run (it|this|them) as ads?|ad usage|perpetual/,
    label: 'content reuse in ads',
  },
];
const DECLINE =
  /not interested|no thanks|no, thanks|no thank you|pass on (this|it)|i'?ll pass|i will pass|declin|can'?t do|cannot do|can'?t take|won'?t be able|not available|not for me|not possible|not this time|fully booked|too busy|\bnahi\b|\bnahin\b|\bnope\b|^no\b|not doing|will skip|skip this/;
const ACCEPT =
  /\b(yes|yess+|yep|yeah|yup|sure|deal|done|confirmed?|agreed?|accept(ed)?|happy to|sounds good|sounds great|count me in|i'?m in|let'?s do (it|this)|works for me|that works|okay|ok|okk+|haan|haa|han ji|ha ji|chalega|kar lenge|kar dunga|kar dungi|go ahead|perfect)\b|👍|✅|🙌|🤝|👌/u;
const UNSURE =
  /not sure|unsure|maybe|perhaps|let me (see|think|check)|will think|thinking about|get back to you|depends|tell me more|\?$/;

// Keep only what the creator actually wrote: drop the quoted thread, signature
// block, and numbers that are not money (phones, dates, times, handles, emails, URLs).
export function cleanReply(text: string): string {
  let t = text.replace(/\r\n?/g, "\n");
  const cut = t.search(/^\s*(on .{3,120}wrote:|-{2,}\s*original message|-{2,}\s*forwarded message|from:\s.+@|sent from my )/im);
  if (cut >= 0) t = t.slice(0, cut);
  t = t.split("\n").filter((l) => !/^\s*>/.test(l)).join("\n");
  const sig = t.search(/^\s*(--\s*|__+|(warm |kind |best )?regards,?|best,|thanks( & regards)?,|cheers,|sincerely,)\s*$/im);
  if (sig > 0) t = t.slice(0, sig);
  return t
    .replace(/https?:\/\/\S+|www\.\S+/gi, " ")
    .replace(/\S+@\S+\.\S+/g, " ")
    .replace(/@[a-z0-9_.]+/gi, " ")
    .replace(/(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, " ")
    .replace(/\b\d{1,2}[:.]\d{2}\s*(am|pm)?\b/gi, " ")
    .replace(/\b\d{1,2}(st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(\s+\d{4})?/gi, " ")
    .replace(/\b(19|20)\d{2}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d+\s*%/g, " ")
    .trim();
}

export function classifyRules(raw: string): Classification {
  const body = cleanReply(raw);
  const t = body.toLowerCase().trim();
  const fees = extractFees(body);
  const extras = EXTRA.filter(e => e.re.test(t)).map(e => e.label);
  const unsure = UNSURE.test(t);
  const yes = ACCEPT.test(t) && !/not sure|unsure/.test(t);
  const r = (intent: Intent, fee: number | null = null): Classification => ({
    intent,
    fee,
    extras,
    source: 'rules',
  });

  if (!t) return r('unclear');
  if (OPTOUT.test(t)) return r('optout');
  if (extras.length)
    return r('extra_terms', fees.length === 1 ? fees[0] : null);
  // "15k se kam nahi hoga" / "not less than 15k" is a price floor, not a no.
  const floor = fees.length === 1 && /(se )?kam nahi|not less than|no less than|nothing (less|below)|not below|can'?t go (lower|below)/.test(t);
  if (DECLINE.test(t) && !floor && !(yes && fees.length)) return r('decline');
  if (fees.length > 1) return r('unclear'); // e.g. "10k for a reel, 15k with stories"
  const fee = fees[0] ?? null;
  if (fee !== null) return r(yes ? 'accept' : 'counter', fee);
  if (yes && !unsure) return r('accept');
  return r('unclear');
}

const SYSTEM = `You read one email reply from an influencer to a skincare brand's paid collaboration offer and return JSON only.
Fields:
- intent: "accept" (clearly says yes), "counter" (asks for a different fee), "decline" (says no), "optout" (asks not to be emailed again), "extra_terms" (asks for exclusivity, rights to reuse content in ads, or other terms not in the brief), "unclear" (cannot tell, e.g. "maybe", or two different prices).
- fee: the single fee in rupees they ask for or agree to, as a number, else null. 15k = 15000, 1.5L = 150000. Follower or audience counts are NOT fees.
- extras: list of extra terms requested, else [].
Rules: optout wins over everything. Asking for exclusivity or ad reuse makes intent "extra_terms" even if they also accept. Audience size or other offers do not change the intent. Replies may be in Hinglish.`;

export async function classify(
  text: string,
  offeredFee: number,
  useAI = true,
): Promise<Classification> {
  const rules = classifyRules(text);
  const key = process.env.OPENROUTER_API_KEY;
  if (!useAI || !key || !text.trim()) return rules;
  // Hard signals the model may not overrule.
  if (rules.intent === 'optout' || rules.intent === 'extra_terms') return rules;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 12000);
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: ctl.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL || 'google/gemini-4-neon',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          {
            role: 'user',
            content: `Fee currently offered: ${offeredFee}\nReply:\n"""${cleanReply(text)}"""`,
          },
        ],
      }),
    });
    clearTimeout(timer);
    if (!res.ok) return rules;
    const data = await res.json();
    const content: string = data?.choices?.[0]?.message?.content ?? '';
    const json = JSON.parse(content.replace(/^```(json)?|```$/g, '').trim());
    const intents: Intent[] = [
      'accept',
      'counter',
      'decline',
      'unclear',
      'optout',
      'extra_terms',
    ];
    if (!intents.includes(json.intent)) return rules;
    let fee =
      typeof json.fee === 'number' && json.fee > 0
        ? Math.round(json.fee)
        : null;
    // A fee the model reports must actually appear in the text as money.
    const seen = extractFees(cleanReply(text));
    if (fee !== null && !seen.includes(fee))
      fee = seen.length === 1 ? seen[0] : null;
    if (json.intent === 'counter' && fee === null) return rules;
    const extras = Array.isArray(json.extras) ? json.extras.map(String) : [];
    return { intent: json.intent, fee, extras, source: 'llm' };
  } catch {
    return rules;
  }
}
