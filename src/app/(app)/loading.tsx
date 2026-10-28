export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="stack" style={{ paddingTop: 12 }}>
      <div style={{ height: 38, width: 240, borderRadius: 10, background: 'var(--card)' }} />
      <div className="grid-auto">{[0, 1, 2, 3].map((i) => <div key={i} style={{ height: 96, borderRadius: 18, background: 'var(--card)' }} />)}</div>
      <div style={{ height: 260, borderRadius: 18, background: 'var(--card)' }} />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
