import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { supabaseService } from "@/lib/supabase/server";
import { supabaseRouteClient } from "@/lib/supabase/route";
import { asDateOnly } from "@/lib/parse/dates";
import { sha256 } from "@/lib/hash";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cellText(v: any): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v).trim();
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    if ("text" in v && typeof (v as any).text === "string") return (v as any).text.trim();
    if ("result" in v) return String((v as any).result).trim();
    if ("richText" in v && Array.isArray((v as any).richText))
      return (v as any).richText.map((x: any) => x?.text || "").join("").trim();
  }
  return String(v).trim();
}

function asBool(v: any): boolean | null {
  const s = cellText(v).toLowerCase();
  if (!s) return null;
  if (["true", "yes", "y", "1"].includes(s)) return true;
  if (["false", "no", "n", "0"].includes(s)) return false;
  return null;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function sniffIsXlsx(buf: Buffer): boolean {
  // XLSX is a zip; first 2 bytes are "PK"
  return buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b;
}

function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const s = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];

    if (inQuotes) {
      if (ch === '"') {
        const next = s[i + 1];
        if (next === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }

    if (ch === ",") {
      row.push(field);
      field = "";
      continue;
    }

    if (ch === "\n") {
      row.push(field);
      field = "";
      if (!(row.length === 1 && row[0] === "")) rows.push(row);
      row = [];
      continue;
    }

    field += ch;
  }

  row.push(field);
  if (!(row.length === 1 && row[0] === "")) rows.push(row);

  const headers = (rows.shift() || []).map((h) => h.trim());
  return { headers, rows };
}

function buildHeaderIndex(headers: string[]): Record<string, number> {
  const m: Record<string, number> = {};
  headers.forEach((h, i) => {
    const key = (h || "").trim();
    if (key) m[key] = i;
  });
  return m;
}

function buildHeaderMapFromSheet(ws: ExcelJS.Worksheet): Record<string, number> {
  const headerRow = ws.getRow(1);
  const headers: Record<string, number> = {};
  headerRow.eachCell((cell, col) => {
    const key = cellText(cell.value);
    if (key) headers[key] = col;
  });
  return headers;
}

function findWorksheetByHeaders(wb: ExcelJS.Workbook, required: string[]) {
  for (const ws of wb.worksheets) {
    const h = buildHeaderMapFromSheet(ws);
    if (required.every((r) => !!h[r])) return ws;
  }
  return null;
}

export async function POST(req: Request) {
  try {
    // --- auth (admin-only) ---
    const auth = await supabaseRouteClient();
    const { data: userData } = await auth.auth.getUser();
    if (!userData?.user) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

    const supa = supabaseService();
    const { data: admin } = await supa
      .from("admin_users")
      .select("user_id")
      .eq("user_id", userData.user.id)
      .maybeSingle();

    if (!admin) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

    // --- read raw body (CSV or XLSX) ---
    const buf = Buffer.from(await req.arrayBuffer());
    if (!buf.length) return NextResponse.json({ error: "Empty upload body" }, { status: 400 });

    const required = ["First Name", "Last Name", "User", "Active User", "Entity ID", "Entity Title", "Completion Date"];

    type GreatlandRow = {
      user: string;
      firstName: string;
      lastName: string;
      activeUser: boolean | null;
      entityId: string;
      entityTitle: string;
      completionDate: string | null;
    };

    const contentType = (req.headers.get("content-type") || "").toLowerCase();
const rawName = req.headers.get("x-filename") || "";
const filename = decodeURIComponent(rawName).toLowerCase();

const isCsv =
  filename.endsWith(".csv") ||
  contentType.includes("text/csv") ||
  contentType.includes("application/csv");

const looksXlsx = !isCsv;


    const parsedRows: GreatlandRow[] = [];

    if (looksCSV) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf);

      const ws = findWorksheetByHeaders(wb, required);
      if (!ws) return NextResponse.json({ error: "Could not find worksheet with required Greatland headers." }, { status: 400 });

      const h = buildHeaderMapFromSheet(ws);

      for (let r = 2; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const user = cellText(row.getCell(h["User"]).value);
        if (!user) continue;

        parsedRows.push({
          user,
          firstName: cellText(row.getCell(h["First Name"]).value),
          lastName: cellText(row.getCell(h["Last Name"]).value),
          activeUser: asBool(row.getCell(h["Active User"]).value),
          entityId: cellText(row.getCell(h["Entity ID"]).value),
          entityTitle: cellText(row.getCell(h["Entity Title"]).value),
          completionDate: asDateOnly(row.getCell(h["Completion Date"]).value),
        });
      }
    } else {
      const text = buf.toString("utf8");
      const { headers, rows } = parseCsv(text);
      const idx = buildHeaderIndex(headers);

      const missing = required.filter((r) => idx[r] == null);
      if (missing.length) return NextResponse.json({ error: `CSV missing headers: ${missing.join(", ")}` }, { status: 400 });

      for (const r of rows) {
        const user = (r[idx["User"]] || "").trim();
        if (!user) continue;

        parsedRows.push({
          user,
          firstName: (r[idx["First Name"]] || "").trim(),
          lastName: (r[idx["Last Name"]] || "").trim(),
          activeUser: asBool(r[idx["Active User"]] || ""),
          entityId: (r[idx["Entity ID"]] || "").trim(),
          entityTitle: (r[idx["Entity Title"]] || "").trim(),
          completionDate: asDateOnly(r[idx["Completion Date"]] || ""),
        });
      }
    }

    // --- dedupe people + records ---
    const peopleMap = new Map<string, any>();
    const recordByHash = new Map<string, any>();

    for (const r of parsedRows) {
      const fullName = `${r.firstName} ${r.lastName}`.trim() || r.user;

      if (!peopleMap.has(r.user)) {
        peopleMap.set(r.user, {
          dataset_key: "greatland",
          external_id: r.user,
          first_name: r.firstName || null,
          last_name: r.lastName || null,
          full_name: fullName,
          active_user: r.activeUser,
          entity_id: r.entityId || null,
        });
      }

      const rowHash = sha256(`greatland|${r.user}|${r.entityTitle}|${r.completionDate || ""}`);
      recordByHash.set(rowHash, {
        external_id: r.user,
        entity_title: r.entityTitle,
        completion_date: r.completionDate,
        row_hash: rowHash,
      });
    }

    const rowsRead = parsedRows.length;

    // --- upsert people ---
    const peopleArr = Array.from(peopleMap.values());
    const peopleIdMap = new Map<string, string>();
    let upserts = 0;

    for (const batch of chunk(peopleArr, 500)) {
      const { data, error } = await supa
        .from("people")
        .upsert(batch, { onConflict: "dataset_key,external_id" })
        .select("id, external_id");
      if (error) throw error;
      (data || []).forEach((p) => peopleIdMap.set(p.external_id, p.id));
      upserts += data?.length || 0;
    }

    // --- upsert records ---
    const records = Array.from(recordByHash.values())
      .map((r) => {
        const personId = peopleIdMap.get(r.external_id);
        if (!personId) return null;
        return {
          person_id: personId,
          entity_title: r.entity_title || null,
          completion_date: r.completion_date,
          row_hash: r.row_hash,
        };
      })
      .filter(Boolean) as any[];

    let recordsInserted = 0;
    for (const batch of chunk(records, 500)) {
      const { data, error } = await supa
        .from("person_records")
        .upsert(batch, { onConflict: "row_hash" })
        .select("id");
      if (error) throw error;
      recordsInserted += data?.length || 0;
    }

    return NextResponse.json({
      ok: true,
      rowsRead,
      upserts,
      recordsInserted,
      recordsSkipped: Math.max(0, records.length - recordsInserted),
      format: looksXlsx ? "xlsx" : "csv",
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Import failed" }, { status: 500 });
  }
}
