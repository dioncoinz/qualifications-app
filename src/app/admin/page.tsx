"use client";

import Link from "next/link";
import { useState } from "react";

export default function AdminPage() {
  const [greatlandFile, setGreatlandFile] = useState<File | null>(null);
  const [contractorFile, setContractorFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<null | "greatland" | "contractor">(null);
  const [msg, setMsg] = useState("");

  async function runContractorFormData(file: File | null) {
    if (!file) return;
    setBusy("contractor");
    setMsg("");

    try {
      const fd = new FormData();
      fd.append("file", file);

      const res = await fetch("/api/import/contractor", {
        method: "POST",
        body: fd, // multipart
      });

      const json = await res.json().catch(() => ({} as any));

      if (!res.ok) {
        setMsg(`❌ CONTRACTOR import failed (${res.status}): ${json?.error || "Unknown error"}`);
      } else {
        setMsg(
          `✅ CONTRACTOR imported: rowsRead=${json.rowsRead}, upserts=${json.upserts}, inserted=${json.recordsInserted}, skipped=${json.recordsSkipped}`
        );
      }
    } catch (e: any) {
      setMsg(`❌ CONTRACTOR import failed: ${e?.message || "Unknown error"}`);
    } finally {
      setBusy(null);
    }
  }

  // Greatland: send RAW file body (avoids multipart parsing problems)
  async function runGreatlandRaw(file: File | null) {
    if (!file) return;
    setBusy("greatland");
    setMsg("");

    try {
      const res = await fetch("/api/import/greatland", {
        method: "POST",
        headers: {
          "content-type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "x-filename": encodeURIComponent(file.name),
        },
        body: file,
      });

      const json = await res.json().catch(() => ({} as any));

      if (!res.ok) {
        setMsg(`❌ GREATLAND import failed (${res.status}): ${json?.error || "Unknown error"}`);
      } else {
        setMsg(
          `✅ GREATLAND imported: rowsRead=${json.rowsRead}, upserts=${json.upserts}, inserted=${json.recordsInserted}, skipped=${json.recordsSkipped}`
        );
      }
    } catch (e: any) {
      setMsg(`❌ GREATLAND import failed: ${e?.message || "Unknown error"}`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <main style={{ maxWidth: 980, margin: "30px auto", padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900 }}>Admin — Import Spreadsheets</div>
          <div style={{ opacity: 0.75 }}>
            Import Greatland + Contractor spreadsheets into Supabase.
          </div>
        </div>
        <Link href="/" style={{ textDecoration: "none" }}>← Home</Link>
      </div>

      <div style={{ display: "grid", gap: 16, marginTop: 18 }}>
        <section style={card}>
          <div style={{ fontWeight: 900 }}>Greatland Employee</div>
          <div style={{ opacity: 0.7, fontSize: 13 }}>
            Upload uses RAW file body (more reliable).
            <br />
            Headers: First Name, Last Name, User, Active User, Entity ID, Entity Title, Completion Date
          </div>

          <input
            type="file"
            accept=".csv"
            onChange={(e) => setGreatlandFile(e.target.files?.[0] || null)}
            disabled={busy !== null}
          />

          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button
              type="button"
              onClick={() => runGreatlandRaw(greatlandFile)}
              disabled={!greatlandFile || busy !== null}
              style={btn(busy === "greatland")}
            >
              {busy === "greatland" ? "Importing..." : "Import Greatland"}
            </button>

            {greatlandFile && <span style={{ opacity: 0.75, fontSize: 13 }}>{greatlandFile.name}</span>}
          </div>
        </section>

        <section style={card}>
          <div style={{ fontWeight: 900 }}>Contractor</div>
          <div style={{ opacity: 0.7, fontSize: 13 }}>
            Upload uses FormData (multipart).
            <br />
            Headers: Sitepass ID, Full Name, Employer, Site Training - Training Type, Site Training - Expiry Date
          </div>

          <input
            type="file"
            accept=".xlsx"
            onChange={(e) => setContractorFile(e.target.files?.[0] || null)}
            disabled={busy !== null}
          />

          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button
              type="button"
              onClick={() => runContractorFormData(contractorFile)}
              disabled={!contractorFile || busy !== null}
              style={btn(busy === "contractor")}
            >
              {busy === "contractor" ? "Importing..." : "Import Contractor"}
            </button>

            {contractorFile && <span style={{ opacity: 0.75, fontSize: 13 }}>{contractorFile.name}</span>}
          </div>
        </section>

        {msg && (
          <div style={{ padding: 12, border: "1px solid #eee", borderRadius: 12, background: "#fafafa" }}>
            {msg}
          </div>
        )}
      </div>
    </main>
  );
}

const card: React.CSSProperties = {
  border: "1px solid #eee",
  borderRadius: 12,
  padding: 16,
  display: "grid",
  gap: 10,
};

function btn(isBusy: boolean): React.CSSProperties {
  return {
    padding: "10px 12px",
    borderRadius: 10,
    border: "1px solid #111",
    background: isBusy ? "#444" : "#111",
    color: "#fff",
    fontWeight: 900,
    cursor: isBusy ? "not-allowed" : "pointer",
  };
}
