import { NextResponse } from "next/server";
import { runFile } from "@/lib/engine";
import type { Reply } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST multipart/form-data with field "file" (.xlsx). Optional field "replies":
// JSON array of { inviteId, round, text } that overrides the Replies sheet per invite.
export async function POST(req: Request) {
  try {
    const ct = req.headers.get("content-type") || "";
    let buf: Buffer | null = null;
    let replies: Reply[] = [];
    if (ct.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file") ?? [...form.values()].find((v) => typeof v !== "string");
      if (file && typeof file !== "string") buf = Buffer.from(await file.arrayBuffer());
      const r = form.get("replies");
      if (typeof r === "string" && r.trim()) replies = JSON.parse(r);
    } else {
      const ab = await req.arrayBuffer();
      if (ab.byteLength) buf = Buffer.from(ab);
    }
    if (!buf || buf.length === 0)
      return NextResponse.json({ ok: false, errors: ["No file uploaded. Send an .xlsx file in the form field \"file\"."], emails: [], sentToCreators: 0 }, { status: 400 });
    const result = await runFile(buf, replies);
    return NextResponse.json(result, { status: result.ok ? 200 : 422 });
  } catch (e) {
    return NextResponse.json({ ok: false, errors: [`Could not process the upload: ${(e as Error).message}`], emails: [], sentToCreators: 0 }, { status: 400 });
  }
}

export async function GET() {
  return NextResponse.json({
    usage: "POST an .xlsx (multipart field 'file') to this endpoint. Sheets: Creators, Invitations, optional Replies (Invite ID, Round, Reply).",
  });
}
