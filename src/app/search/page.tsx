import Link from "next/link";
import { supabaseServerAuth } from "@/lib/supabase/server-auth";

type Dataset = "contractor" | "greatland";

type SearchParams = {
  dataset?: string;
  q?: string;
  company?: string; // contractor employer
  title?: string;   // greatland entity title
  id?: string;      // external id (User/Sitepass)
};

export default async function SearchPage(props: { searchParams: Promise<SearchParams> }) {
  const searchParams = await props.searchParams;

  const dataset: Dataset = searchParams.dataset === "greatland" ? "greatland" : "contractor";

  const q = (searchParams.q || "").trim();
  const company = (searchParams.company || "").trim();
  const title = (searchParams.title || "").trim();
  const id = (searchParams.id || "").trim();

  const supa = await supabaseServerAuth();

  // Base query: people table
  let peopleQ = supa
    .from("people")
    .select("id, full_name, external_id, entity_id, active_user, dataset_key")
    .eq("dataset_key", dataset)
    .order("full_name", { ascending: true })
    .limit(200);

  if (q) peopleQ = peopleQ.ilike("full_name", `%${q}%`);
  if (id) peopleQ = peopleQ.ilike("external_id", `%${id}%`);

  // Optional filter via records
  if ((dataset === "contractor" && company) || (dataset === "greatland" && title)) {
    let recQ = supa.from("person_records").select("person_id").limit(10000);

    if (dataset === "contractor" && company) recQ = recQ.ilike("employer", `%${company}%`);
    if (dataset === "greatland" && title) recQ = recQ.ilike("entity_title", `%${title}%`);

    const { data: recRows, error: recErr } = await recQ;
    if (recErr) {
      return (
        <main style={{ maxWidth: 980, margin: "30px auto", padding: 20 }}>
          <div style={{ color: "crimson" }}>{recErr.message}</div>
          <Link href="/">← Back</Link>
        </main>
      );
    }

    const ids = Array.from(new Set((recRows || []).map((r) => r.person_id)));
    if (ids.length === 0) {
      peopleQ = peopleQ.eq("id", "00000000-0000-0000-0000-000000000000");
    } else {
      peopleQ = peopleQ.in("id", ids);
    }
  }

  const { data: people, error } = await peopleQ;

  return (
    <main style={{ maxWidth: 980, margin: "30px auto", padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 900 }}>
            Search — {dataset === "contractor" ? "Contractor" : "Greatland Employee"}
          </div>
          <div style={{ opacity: 0.7 }}>Search by name, optional filters, or ID.</div>
        </div>
        <Link href="/" style={{ textDecoration: "none" }}>← Back</Link>
      </div>

      <form
        style={{
          marginTop: 16,
          display: "grid",
          gap: 10,
          gridTemplateColumns: "2fr 1.5fr 1fr 0.8fr",
        }}
      >
        <input name="dataset" defaultValue={dataset} hidden />

        <input placeholder="Name contains..." name="q" defaultValue={q} style={inp} />

        {dataset === "contractor" ? (
          <input placeholder="Employer contains..." name="company" defaultValue={company} style={inp} />
        ) : (
          <input placeholder="Entity Title contains..." name="title" defaultValue={title} style={inp} />
        )}

        <input
          placeholder={dataset === "contractor" ? "Sitepass ID..." : "User..."}
          name="id"
          defaultValue={id}
          style={inp}
        />

        <button style={btn}>Search</button>
      </form>

      {error && <div style={{ marginTop: 14, color: "crimson" }}>{error.message}</div>}

      <div style={{ marginTop: 18, border: "1px solid #eee", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ padding: 12, fontWeight: 900, background: "#fafafa" }}>
          Results {people ? `(${people.length})` : ""}
        </div>

        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left" }}>
              <th style={th}>Full Name</th>
              <th style={th}>{dataset === "contractor" ? "Sitepass ID" : "User"}</th>
              {dataset === "greatland" && <th style={th}>Entity ID</th>}
              {dataset === "greatland" && <th style={th}>Active</th>}
              <th style={th}></th>
            </tr>
          </thead>

          <tbody>
            {(people || []).map((p) => (
              <tr key={p.id} style={{ borderTop: "1px solid #eee" }}>
                <td style={td}>{p.full_name}</td>
                <td style={td}>{p.external_id}</td>
                {dataset === "greatland" && <td style={td}>{p.entity_id || ""}</td>}
                {dataset === "greatland" && (
                  <td style={td}>{p.active_user == null ? "" : p.active_user ? "Yes" : "No"}</td>
                )}
                <td style={td}>
                  <Link href={`/person/${p.id}`} style={{ fontWeight: 900, textDecoration: "none" }}>
                    View →
                  </Link>
                </td>
              </tr>
            ))}

            {!people?.length && (
              <tr>
                <td style={td} colSpan={dataset === "greatland" ? 5 : 4}>
                  No matches
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}

const inp: React.CSSProperties = {
  padding: "10px 12px",
  borderRadius: 10,
  border: "1px solid #ddd",
};

const btn: React.CSSProperties = {
  padding: "10px 12px",
  borderRadius: 10,
  border: "1px solid #111",
  background: "#111",
  color: "#fff",
  fontWeight: 900,
};

const th: React.CSSProperties = { padding: 12, fontSize: 12, opacity: 0.7 };
const td: React.CSSProperties = { padding: 12 };
