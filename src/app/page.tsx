import Link from "next/link";

export default function Home() {
  return (
    <main style={{ maxWidth: 820, margin: "40px auto", padding: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 24 }}>
        <img src="/logo.png" alt="Company logo" style={{ height: 54 }} />
        <div>
          <div style={{ fontWeight: 900, fontSize: 20 }}>Qualifications Lookup</div>
          <div style={{ opacity: 0.7 }}>Select dataset</div>
        </div>
      </div>

      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "1fr 1fr" }}>
        <Link href="/search?dataset=contractor" style={btnStyle}>Contractor</Link>
        <Link href="/search?dataset=greatland" style={btnStyle}>Greatland Employee</Link>
      </div>
    </main>
  );
}

const btnStyle: React.CSSProperties = {
  display: "block",
  textAlign: "center",
  padding: "18px 16px",
  border: "1px solid #ddd",
  borderRadius: 12,
  textDecoration: "none",
  fontWeight: 900,
};
