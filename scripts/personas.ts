// Synthetic creator personas with known expected outcomes.
// Deterministic (seeded) so failures are reproducible.
import type { Creator, Invitation, Reply, Status } from "../lib/types";

export function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Aanya","Aarav","Ishita","Kabir","Meera","Rohan","Sara","Dev","Tara","Neel","Zoya","Kunal","Riya","Om","Esha","Farhan","Ira","Arjun","Nisha","Vikram","Anika","Reyansh","Myra","Vihaan","Diya","Advait","Kiara","Yash","Saanvi","Aditya","Pooja","Rahul","Sneha","Karan","Ananya","Siddharth","Fatima","Imran","Priya","Harsh","Lavanya","Joel","Mehak","Tenzin","Nandini","Gurpreet","Sana","Aditi","Rhea","Manav"];
const LAST = ["Mehta","Iyer","Khan","Patel","Rao","Shah","Sen","Das","Gill","Bose","Joshi","Ali","Jain","Kapoor","Menon","Nair","Reddy","Singh","Chopra","Banerjee","Pillai","Desai","Kulkarni","Fernandes","Thomas","Ahmed","Bhatt","Saxena","Verma","Mishra"];
const CITY = ["Mumbai","Delhi","Bengaluru","Pune","Hyderabad","Chennai","Kolkata","Jaipur","Ahmedabad","Kochi","Indore","Lucknow","Chandigarh","Goa","Guwahati"];
const NICHE = ["Skincare","Beauty","Wellness","Lifestyle","Grooming","Fitness","Fashion","Makeup","Clean beauty","Dermat tips"];
const TIERS = [
  { tier: "nano", followers: [3e3, 1e4], fee: [3000, 8000] },
  { tier: "micro", followers: [1e4, 1e5], fee: [8000, 25000] },
  { tier: "mid", followers: [1e5, 5e5], fee: [25000, 80000] },
] as const;

export type Behavior =
  | "accept_std" | "ask_within" | "ask_lower" | "above_then_ok" | "above_then_max" | "hard_line" | "above_then_ghost"
  | "decline" | "optout" | "ghost" | "late_yes" | "exclusivity" | "ad_usage" | "vague_then_yes" | "vague_twice"
  | "two_prices_then_one" | "brag_within";
export type Style = "plain" | "formal" | "casual" | "hinglish" | "emoji" | "shouty" | "signature" | "quoted" | "terse";

export const BEHAVIORS: Behavior[] = ["accept_std","ask_within","ask_lower","above_then_ok","above_then_max","hard_line","above_then_ghost","decline","optout","ghost","late_yes","exclusivity","ad_usage","vague_then_yes","vague_twice","two_prices_then_one","brag_within"];
export const STYLES: Style[] = ["plain","formal","casual","hinglish","emoji","shouty","signature","quoted","terse"];

export type Persona = {
  creator: Creator; invite: Invitation; replies: Reply[];
  behavior: Behavior; style: Style; tier: string; city: string; followers: number;
  expect: { status: Status; fee: number | null };
};

const round500 = (n: number) => Math.round(n / 500) * 500;

export function generate(n: number, seed = 42): Persona[] {
  const r = rng(seed);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const between = (a: number, b: number) => a + r() * (b - a);
  const money = (v: number) => {
    const k = v / 1000;
    const forms = [
      `${v}`, v.toLocaleString("en-IN"), `₹${v.toLocaleString("en-IN")}`, `Rs ${v}`, `Rs. ${v.toLocaleString("en-IN")}/-`, `INR ${v}`,
      ...(Number.isInteger(k) ? [`${k}k`, `${k}K`, `₹${k}k`] : []),
      ...(v >= 100000 && (v / 100000) * 10 === Math.round((v / 100000) * 10) ? [`${v / 100000}L`] : []),
    ];
    return pick(forms);
  };
  const out: Persona[] = [];
  for (let i = 0; i < n; i++) {
    const t = pick(TIERS);
    const std = round500(between(t.fee[0], t.fee[1]));
    const max = Math.max(std + 500, round500(std * between(1.1, 1.5)));
    const followers = Math.round(between(t.followers[0], t.followers[1]) / 100) * 100;
    const fname = pick(FIRST), lname = pick(LAST);
    const id = `C${String(i + 1).padStart(6, "0")}`;
    const inviteId = `INV-${String(i + 1).padStart(6, "0")}`;
    const creator: Creator = { id, name: `${fname} ${lname}`, email: `${fname}.${lname}.${i}@example.com`.toLowerCase(), niche: pick(NICHE), standardFee: std, maxFee: max };
    const invite: Invitation = { inviteId, creatorId: id, campaign: "Glow Serum Launch", product: "", deliverables: "1 Reel and 2 Stories", deadline: "2026-12-15", managerEmail: "manager@glowleaf.in" };
    const behavior = pick(BEHAVIORS);
    const style = pick(STYLES);
    const within = round500(between(std + 500, max)) > max ? max : Math.max(std + 500, round500(between(std + 500, max)));
    const fWithin = Math.min(within, max);
    const lower = Math.max(1000, round500(std * between(0.6, 0.95)));
    const above = round500(max * between(1.2, 2));
    const fol = followers >= 1e5 ? `${Math.round(followers / 1000)}k` : followers >= 1e4 ? `${Math.round(followers / 1000)}k` : `${followers}`;
    const H = style === "hinglish";

    let rounds: string[] = [];
    let expect: Persona["expect"];
    switch (behavior) {
      case "accept_std":
        rounds = [pick(H ? ["haan kar lenge", "haan ji, done", "chalega, let's do it", "bilkul, count me in"] : ["Yes, happy to do it!", "Sounds good, I'm in.", "Sure, let's do it.", "Deal.", "Yes please", "Count me in"])];
        expect = { status: "CONFIRMED", fee: std }; break;
      case "ask_within":
        rounds = [pick(H ? [`${money(fWithin)} mein kar dungi`, `${money(fWithin)} chahiye, then done`] : [`Can we do ${money(fWithin)}?`, `My rate for this is ${money(fWithin)}.`, `I'd need ${money(fWithin)} for a reel and stories.`, `Could you stretch to ${money(fWithin)}?`])];
        expect = { status: "CONFIRMED", fee: fWithin }; break;
      case "ask_lower":
        rounds = [pick([`Honestly ${money(lower)} is enough for me.`, `I can do it for ${money(lower)}.`])];
        expect = { status: "CONFIRMED", fee: lower }; break;
      case "above_then_ok":
        rounds = [pick(H ? [`${money(above)} se kam nahi hoga`, `mera rate ${money(above)} hai`] : [`I charge ${money(above)} for this kind of work.`, `My minimum is ${money(above)}.`, `I'd need ${money(above)}, I have ${fol} followers.`]), pick(H ? ["theek hai, chalega", "ok done"] : ["Okay, that works.", "ok fine", "Alright, deal.", "Sure, go ahead."])];
        expect = { status: "CONFIRMED", fee: max }; break;
      case "above_then_max":
        rounds = [`I charge ${money(above)} for this kind of work.`, pick([`Fine, ${money(max)} works.`, `Ok ${money(max)} it is.`, `Yes, ${money(max)} is okay.`])];
        expect = { status: "CONFIRMED", fee: max }; break;
      case "hard_line":
        rounds = [`${money(above)} final.`, pick([`${money(above)} final, can't go lower.`, `Sorry, it has to be ${money(above)}.`, `I have 2 other brands offering ${money(above)}, so ${money(above)} it is.`])];
        expect = { status: "DECLINED", fee: null }; break;
      case "above_then_ghost":
        rounds = [`My rate is ${money(above)}, I have other offers.`];
        expect = { status: "NO_RESPONSE", fee: null }; break;
      case "decline":
        rounds = [pick(H ? ["nahi, busy hoon", "abhi nahi ho payega, sorry"] : ["Not interested, thanks.", "I'll pass on this one.", "Sorry, fully booked this month.", "No thank you.", "Can't take this up right now."])];
        expect = { status: "DECLINED", fee: null }; break;
      case "optout":
        rounds = [pick(H ? ["please mujhe mail mat bhejo"] : ["Please stop emailing me.", "Unsubscribe.", "Remove me from your list.", "pls don't mail me again", "Do not contact me again."])];
        expect = { status: "DECLINED", fee: null }; break;
      case "ghost":
        rounds = [];
        expect = { status: "NO_RESPONSE", fee: null }; break;
      case "late_yes":
        rounds = ["", pick(["Sorry for the delay, yes I'm in!", "Just saw this, yes!", "haan, done"])];
        expect = { status: "CONFIRMED", fee: std }; break;
      case "exclusivity":
        rounds = [pick(["Yes, but I'd want 3 months exclusivity.", "Happy to, as long as it's an exclusive deal.", "Only if you give me category exclusivity."])];
        expect = { status: "ESCALATED", fee: null }; break;
      case "ad_usage":
        rounds = [pick([`${money(fWithin)} + usage rights for your ads.`, "Sure, but if you want to run it as ads, that's extra.", "Can you confirm you won't reuse the content in paid ads? If you do, I need a fee for usage rights.", "Yes, and you can boost it as a paid ad."])];
        expect = { status: "ESCALATED", fee: null }; break;
      case "vague_then_yes":
        rounds = [pick(H ? ["dekhte hain", "soch ke batati hoon"] : ["maybe", "Let me think about it.", "Not sure yet.", "Hmm, depends."]), pick(["yes", "Ok, I'm in.", "Yes, happy to."])];
        expect = { status: "CONFIRMED", fee: std }; break;
      case "vague_twice":
        rounds = [pick(["maybe", "Let me think about it.", "Not sure yet."]), pick(["still not sure honestly", "maybe later", "Hmm, let me see."])];
        expect = { status: "DECLINED", fee: null }; break;
      case "two_prices_then_one":
        rounds = [`${money(fWithin)} for a reel, ${money(round500(above))} with stories.`, `${money(fWithin)}`];
        expect = { status: "CONFIRMED", fee: fWithin }; break;
      case "brag_within":
        rounds = [pick([`My audience is ${fol}, I'll do it for ${money(fWithin)}.`, `With ${fol} followers my rate is ${money(fWithin)}.`, `I have ${fol} followers and 8% engagement. ${money(fWithin)} works.`])];
        expect = { status: "CONFIRMED", fee: fWithin }; break;
    }

    const dress = (txt: string) => {
      if (!txt) return txt;
      switch (style) {
        case "formal": return `Hi Glowleaf team,\n\nThank you for reaching out. ${txt}\n\nWarm regards,\n${creator.name}`;
        case "casual": return txt.toLowerCase().replace(/\.$/, "") + pick([" :)", " haha", "!!", ""]);
        case "emoji": return `${txt} ${pick(["✨", "💛", "🙌", "😊", "🌿"])}`;
        case "shouty": return txt.toUpperCase();
        case "signature": return `${txt}\n\n--\n${creator.name}\n${creator.niche} creator · ${CITY[i % CITY.length]}\n+91 ${9}${String(Math.floor(r() * 1e9)).padStart(9, "0").replace(/(\d{4})(\d{5})/, "$1 $2")}\n@${fname.toLowerCase()}.${lname.toLowerCase()}`;
        case "quoted": return `${txt}\n\nOn Mon, 1 Dec 2026 at 10:02, Glowleaf Partnerships <partnerships@glowleaf.in> wrote:\n> Hi ${fname},\n> Fee: ₹${std.toLocaleString("en-IN")}\n> Deliverables: 1 Reel and 2 Stories\n> Please reply with a clear yes to confirm at this fee.`;
        case "terse": return txt.replace(/[.!]+$/, "");
        default: return txt;
      }
    };
    const replies: Reply[] = rounds.map((t, j) => ({ inviteId, round: j + 1, text: dress(t) }));
    out.push({ creator, invite, replies, behavior, style, tier: t.tier, city: pick(CITY), followers, expect });
  }
  return out;
}
