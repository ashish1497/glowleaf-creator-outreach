import * as XLSX from "xlsx";
import { writeFileSync } from "fs";

const creators = [
  { "Creator ID": "CR-001", Name: "Aanya Mehta", Email: "aanya@example.com", Niche: "Skincare", "Standard Fee": 12000, "Max Fee": 15000 },
  { "Creator ID": "CR-002", Name: "Rohan Iyer", Email: "rohan@example.com", Niche: "Grooming", "Standard Fee": 10000, "Max Fee": 13000 },
  { "Creator ID": "CR-003", Name: "Sara Khan", Email: "sara@example.com", Niche: "Beauty", "Standard Fee": 9000, "Max Fee": 11000 },
  { "Creator ID": "CR-004", Name: "Dev Patel", Email: "dev@example.com", Niche: "Wellness", "Standard Fee": 15000, "Max Fee": 18000 },
  { "Creator ID": "CR-005", Name: "Meera Rao", Email: "meera@example.com", Niche: "Skincare", "Standard Fee": 8000, "Max Fee": 10000 },
  { "Creator ID": "CR-006", Name: "Kabir Shah", Email: "kabir@example.com", Niche: "Lifestyle", "Standard Fee": 11000, "Max Fee": 12000 },
];
const inv = (id: string, cr: string) => ({
  "Invite ID": id, "Creator ID": cr, Campaign: "Monsoon Glow", Product: "Vitamin C Serum",
  Deliverables: "1 reel + 2 stories", "Posting Deadline": "2026-12-15", "Manager Email": "priya@glowleaf.in",
});
const invitations = [inv("INV-001", "CR-001"), inv("INV-002", "CR-002"), inv("INV-003", "CR-003"), inv("INV-004", "CR-004"), inv("INV-005", "CR-005"), inv("INV-006", "CR-006")];
const replies = [
  { "Invite ID": "INV-001", Round: 1, Reply: "Love the product! Yes, happy to do it for 12000." },
  { "Invite ID": "INV-002", Round: 1, Reply: "Not interested right now, thanks." },
  { "Invite ID": "INV-004", Round: 1, Reply: "Happy to, but I'd need exclusivity for 3 months and the fee is 16000." },
  { "Invite ID": "INV-005", Round: 1, Reply: "My audience is 400k, I charge 14000 minimum." },
  { "Invite ID": "INV-005", Round: 2, Reply: "Okay fine, 10000 works. Yes." },
  { "Invite ID": "INV-006", Round: 1, Reply: "hmm maybe, let me see" },
  { "Invite ID": "INV-006", Round: 2, Reply: "not sure honestly" },
];

const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(creators), "Creators");
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(invitations), "Invitations");
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(replies), "Replies");
writeFileSync("public/sample-roster.xlsx", XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));

// broken file: unknown creator, missing manager email, creator with no email
const bad = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(bad, XLSX.utils.json_to_sheet([{ ...creators[0], Email: "" }, creators[1]]), "Creators");
XLSX.utils.book_append_sheet(bad, XLSX.utils.json_to_sheet([inv("INV-001", "CR-001"), inv("INV-002", "CR-999"), { ...inv("INV-003", "CR-002"), "Manager Email": "" }]), "Invitations");
writeFileSync("samples/bad-roster.xlsx", XLSX.write(bad, { type: "buffer", bookType: "xlsx" }));

const noSheet = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(noSheet, XLSX.utils.json_to_sheet(creators), "Creators");
writeFileSync("samples/missing-sheet.xlsx", XLSX.write(noSheet, { type: "buffer", bookType: "xlsx" }));
console.log("samples written");
