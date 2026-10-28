import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="container" style={{ maxWidth: 520, textAlign: 'center', paddingTop: 'clamp(60px, 14vh, 140px)' }}>
      <h1 style={{ fontSize: 44 }}>Not found</h1>
      <p className="muted">That page does not exist, or you do not have access to it.</p>
      <p><Link className="btn btn-primary" href="/">Go home</Link></p>
    </div>
  );
}
