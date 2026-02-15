import Link from "next/link";
import { supabaseServerAuth } from "@/lib/supabase/server-auth";

export default async function PersonPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;

  const supa = await supabaseServerAuth();

  const { data: person, error: pErr } = await supa
    .from("people")
    .select("*")
    .eq("id", id)
    .single();

  if (pErr || !person) {
    return (
      <main style={{ maxWidth: 980, margin: "30px auto", padding: 20 }}>
        <div style={{ color: "crimson" }}>{pErr?.message || "Person not found"}</div>
        <Link href="/">← Back</Link>
      </main>
    );
  }

  const isContractor = person.dataset_key === "contractor";

  const { data: records, error: rErr } = await supa
    .from("person_records")
    .select("*")
    .eq("person_id", person.id)
    .order(isContractor ? "expiry_date" : "completion_date", { ascending: true });

  if (rErr) {
    return (
      <main style={{ maxWidth: 980, margin: "30px auto", padding: 20 }}>
        <div style={{ color: "crimson" }}>{rErr.message}</div>
        <Link href={`/search?dataset=${person.dataset_key}`}>← Back to search</Link>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 980, margin: "30px auto", padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div>
          <div style={{ fontSize: 24, fontWeight: 900 }}>{person.full_name}</div>
          <div style={{ opacity: 0.85, marginTop: 6 }}>
            {isContractor ? (
              <>Sitepass ID: <b>{person.external_id}</b></>
            ) : (
              <>User: <b>{person.external_id}</b></>
            )}
          </div>
          {!isContractor && (
            <div style={{ opacity: 0.85, marginTop: 6 }}>
              Entity ID: <b>{person.entity_id || "-"}</b> · Active:{" "}
              <b>{person.active_user == null ? "-" : person.active_user ? "Yes" : "No"}</b>
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <Link href={`/search?dataset=${person.dataset_key}`} style={{ textDecoration: "none" }}>
            ← Back
          </Link>
        </div>
      </div>

      <div style={{ marginTop: 18, border: "1px solid #eee", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ padding: 12, fontWeight: 900, background: "#fafafa" }}>Records</div>

        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left" }}>
              {isContractor ? (
                <>
                  <th style={th}>Employer</th>
                  <th style={th}>Training Type</th>
                  <th style={th}>Expiry Date</th>
                  <th style={th}>Status</th>
                </>
              ) : (
                <>
                  <th style={th}>Entity Title</th>
                  <th style={th}>Completion Date</th>
                </>
              )}
            </tr>
          </thead>

          <tbody>
            {(records || []).map((r: any) => (
              <tr key={r.id} style={{ borderTop: "1px solid #eee" }}>
                {isContractor ? (
                  <>
                    <td style={td}>{r.employer || ""}</td>
                    <td style={td}>{r.training_type || ""}</td>
                    <td style={td}>{r.expiry_date || ""}</td>
                    <td style={td}>{statusFor(r.expiry_date)}</td>
                  </>
                ) : (
                  <>
                    <td style={td}>{r.entity_title || ""}</td>
                    <td style={td}>{r.completion_date || ""}</td>
                  </>
                )}
              </tr>
            ))}

            {!records?.length && (
              <tr>
                <td style={td} colSpan={isContractor ? 4 : 2}>
                  No records
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}

function statusFor(expiryDate?: string | null) {
  if (!expiryDate) return "";
  const d = new Date(expiryDate);
  if (isNaN(d.getTime())) return "";
  const today = new Date();
  const diffDays = Math.ceil((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return "Expired";
  if (diffDays <= 30) return "Expiring (≤30d)";
  return "Valid";
}

const th: React.CSSProperties = { padding: 12, fontSize: 12, opacity: 0.7 };
const td: React.CSSProperties = { padding: 12 };
