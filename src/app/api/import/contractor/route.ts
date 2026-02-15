import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { supabaseService } from "@/lib/supabase/server";
import { supabaseRouteClient } from "@/lib/supabase/route";
import { asDateOnly } from "@/lib/parse/dates";
import { sha256 } from "@/lib/hash";

export const runtime = "nodejs";

function cellText(v: any): string {
  if (!v) return "";
  if (typeof v === "string" || typeof v === "number") return String(v).trim();
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    if ("text" in v) return v.text;
    if ("result" in v) return String(v.result);
    if ("richText" in v) return v.richText.map((r: any) => r.text).join("");
  }
  return String(v).trim();
}

function headers(ws: ExcelJS.Worksheet) {
  const map: Record<string, number> = {};
  ws.getRow(1).eachCell((c, i) => (map[cellText(c.value)] = i));
  return map;
}

function findSheet(wb: ExcelJS.Workbook, req: string[]) {
  for (const ws of wb.worksheets) {
    const h = headers(ws);
    if (req.every((r) => h[r])) return ws;
  }
  return null;
}

function chunk<T>(arr: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export async function POST(req: NextRequest) {
  try {
    // ---------- auth ----------
    const auth = await supabaseRouteClient();
    const { data } = await auth.auth.getUser();
    if (!data?.user)
      return NextResponse.json({ error: "Not logged in" }, { status: 401 });

    const supa = supabaseService();

    const { data: admin } = await supa
      .from("admin_users")
      .select("user_id")
      .eq("user_id", data.user.id)
      .maybeSingle();

    if (!admin)
      return NextResponse.json({ error: "Not authorized" }, { status: 403 });

    // ---------- file ----------
    const form = await req.formData();
    const file = form.get("file") as File | null;
    if (!file)
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await file.arrayBuffer()));

    const required = [
      "Sitepass ID",
      "Full Name",
      "Employer",
      "Site Training - Training Type",
      "Site Training - Expiry Date",
    ];

    const ws = findSheet(wb, required);
    if (!ws)
      return NextResponse.json({ error: "Required headers not found" }, { status: 400 });

    const h = headers(ws);

    // ---------- parse ----------
    const peopleMap = new Map();
    const recordMap = new Map();

    let rowsRead = 0;

    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);

      const id = cellText(row.getCell(h["Sitepass ID"]).value);
      if (!id) continue;

      rowsRead++;

      const name = cellText(row.getCell(h["Full Name"]).value);
      const employer = cellText(row.getCell(h["Employer"]).value);
      const type = cellText(row.getCell(h["Site Training - Training Type"]).value);
      const expiry = asDateOnly(row.getCell(h["Site Training - Training Type"]).value);

      peopleMap.set(id, {
        dataset_key: "contractor",
        external_id: id,
        full_name: name || id,
      });

      const hash = sha256(`${id}|${employer}|${type}|${expiry}`);
      recordMap.set(hash, { id, employer, type, expiry, hash });
    }

    const peopleArr = Array.from(peopleMap.values());

    // ---------- UPSERT PEOPLE ----------
    const idMap = new Map();
    let upserts = 0;

    for (const batch of chunk(peopleArr, 500)) {
      const { data, error } = await supa
        .from("people")
        .upsert(batch, { onConflict: "dataset_key,external_id" })
        .select("id, external_id");

      if (error) throw error;

      data?.forEach((p) => idMap.set(p.external_id, p.id));
      upserts += data?.length || 0;
    }

    // ---------- INSERT RECORDS ----------
    const records = Array.from(recordMap.values())
      .map((r) => ({
        person_id: idMap.get(r.id),
        employer: r.employer || null,
        training_type: r.type || null,
        expiry_date: r.expiry,
        row_hash: r.hash,
      }))
      .filter((r) => r.person_id);

    let inserted = 0;

    for (const batch of chunk(records, 500)) {
      const { data, error } = await supa
        .from("person_records")
        .upsert(batch, { onConflict: "row_hash" })
        .select("id");

      if (error) throw error;
      inserted += data?.length || 0;
    }

    return NextResponse.json({
      ok: true,
      rowsRead,
      upserts,
      recordsInserted: inserted,
      recordsSkipped: records.length - inserted,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
