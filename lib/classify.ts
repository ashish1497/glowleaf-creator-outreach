import type { Classification, Intent } from "./types";

// Extract every money-looking amount from free text: 15000, 15,000, ₹15k, 1.5L, Rs 12,500
export function extractFees(text: string): number[] {
  const out: number[] = [];
  const re = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(k|thousand|l|lakh|lakhs|lac)?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    let n = parseFloat(m[1].replace(/,/g, ""));
    const unit = (m[2] || "").toLowerCase();
    if (unit === "k" || unit === "thousand") n *= 1000;
    else if (unit) n *= 100000;
    if (n >= 500) out.push(Math.round(n)); // ignore follower counts like "3 reels", days etc.
  }
  return out;
}

const has = (t: string, words: RegExp) => words.test(t);

export function classifyRules(raw: string): Classification {
  const t = raw.toLowerCase();
  const fees = extractFees(raw);
  const fee = fees.length ? fees[fees.length - 1] : null;
  const extras: string[] = [];
  if (has(t, /exclusiv/)) extras.push("exclusivity");
  if (has(t, /usage rights|reuse|re-use|whitelist|paid ads?|in ads|for ads|ad rights|boost|repurpose/)) extras.push("content reuse in ads");

  let intent: Intent;
  if (has(t, /unsubscribe|stop emailing|don'?t (email|contact|message)|do not (email|contact)|remove me|no more emails|stop contacting/))
    intent = "optout";
  else if (extras.length) intent = "extra_terms";
  else if (has(t, /not interested|no thanks|no, thanks|pass on this|decline|can'?t do|cannot do|won'?t be able|not available|not for me|i'?ll pass|not possible/))
    intent = "decline";
  else if (fee === null && has(t, /not sure|unsure|maybe|perhaps|let me (see|think|check)|will think|thinking about|\?$/))
    intent = "unclear";
  else if (fee !== null && has(t, /need|want|ask|charge|rate|quote|looking for|minimum|at least|would be|can do it for|for \d|my fee|budget/))
    intent = has(t, /^(yes|yep|deal|done|confirmed|agreed|sounds good|ok|okay)\b/) && !has(t, /but|however|need|want|charge/) ? "accept" : "counter";
  else if (has(t, /\b(yes|yep|yeah|sure|deal|done|confirmed|agreed|accept|happy to|sounds good|count me in|i'?m in|let'?s do it|works for me|okay|ok)\b/))
    intent = "accept";
  else if (fee !== null) intent = "counter";
  else intent = "unclear";

  return { intent, fee, extras, source: "rules" };
}

const SYSTEM = `You read one email reply from an influencer to a brand's collaboration offer and return JSON only.
Fields:
- intent: one of "accept" (clearly says yes to doing it at a fee), "counter" (asks for a different fee), "decline" (says no), "optout" (asks not to be emailed again), "extra_terms" (asks for exclusivity or for rights to reuse their content in ads, or other terms not in the brief), "unclear" (cannot tell).
- fee: the single fee in rupees the creator is asking for or agreeing to, as a number, or null if none is stated. Convert 15k to 15000 and 1.5L to 150000.
- extras: list of extra terms requested, e.g. ["exclusivity"], ["content reuse in ads"], or [].
Rules: optout wins over everything. If they ask for exclusivity or ad reuse, intent is "extra_terms" even if they also accept. Mentions of audience size or other offers do not change the intent. Vague replies like "maybe", "let me think", "what's the deal" are "unclear".`;

export async function classify(text: string, offeredFee: number): Promise<Classification> {
  const rules = classifyRules(text);
  const key = process.env.OPENROUTER_API_KEY;
  if (!key || !text.trim()) return rules;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 12000);
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      signal: ctl.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL || "google/gemini-2.5-flash",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `Fee currently offered: ${offeredFee}\nReply:\n"""${text}"""` },
        ],
      }),
    });
    clearTimeout(timer);
    if (!res.ok) return rules;
    const data = await res.json();
    const content: string = data?.choices?.[0]?.message?.content ?? "";
    const json = JSON.parse(content.replace(/^```(json)?|```$/g, "").trim());
    const intents: Intent[] = ["accept", "counter", "decline", "unclear", "optout", "extra_terms"];
    if (!intents.includes(json.intent)) return rules;
    const fee = typeof json.fee === "number" && json.fee > 0 ? Math.round(json.fee) : null;
    const extras = Array.isArray(json.extras) ? json.extras.map(String) : [];
    // Safety: hard rules beat the model on opt-out and extra terms.
    if (rules.intent === "optout") return rules;
    if (rules.extras.length && json.intent !== "optout")
      return { intent: "extra_terms", fee, extras: rules.extras, source: "llm" };
    return { intent: json.intent, fee, extras, source: "llm" };
  } catch {
    return rules;
  }
}
