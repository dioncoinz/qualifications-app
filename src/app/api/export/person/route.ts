import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { supabaseService } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return new Response("Missing id", { status: 400 });

  const supa = supabaseService();

  const { data: person, error: pErr } = await supa
    .from("people")
    .select("*")
    .eq("id", id)
    .single();

  if (pErr || !person) return new Response("Not found", { status: 404 });

  const { data: records, error: rErr } = await supa
    .from("person_records")
    .select("*")
    .eq("person_id", id);

  if (rErr) return new Response(rErr.message, { status: 500 });

  const wb = new ExcelJS.Workbook();
  wb.creator = "Qualifications Lookup";

  const wsPerson = wb.addWorksheet("Person");
  wsPerson.addRow(["Dataset", person.dataset_key]);
  wsPerson.addRow([person.dataset_key === "contractor" ? "Sitepass ID" : "User", person.external_id]);
  if (person.dataset_key === "greatland") {
    wsPerson.addRow(["First Name", person.first_name || ""]);
    wsPerson.addRow(["Last Name", person.last_name || ""]);
    wsPerson.addRow(["Entity ID", person.entity_id || ""]);
    wsPerson.addRow(["Active User", person.active_user == null ? "" : person.active_user ? "Yes" : "No"]);
  } else {
    wsPerson.addRow(["Full Name", person.full_name || ""]);
  }

  const wsRec = wb.addWorksheet("Records");

  if (person.dataset_key === "greatland") {
    wsRec.addRow(["Entity Title", "Completion Date"]);
    (records || []).forEach((r) => wsRec.addRow([r.entity_title || "", r.completion_date || ""]));
  } else {
    wsRec.addRow(["Employer", "Training Type", "Expiry Date"]);
    (records || []).forEach((r) => wsRec.addRow([r.employer || "", r.training_type || "", r.expiry_date || ""]));
  }

  // light formatting
  wsPerson.columns.forEach((c) => (c.width = 24));
  wsRec.columns.forEach((c) => (c.width = 28));
  wsRec.getRow(1).font = { bold: true };

  const out = await wb.xlsx.writeBuffer();
  const filename = `Qualifications_${person.full_name?.replace(/[^a-z0-9]+/gi, "_") || person.external_id}.xlsx`;

  return new Response(out, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
