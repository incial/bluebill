'use client';

import { useEffect } from 'react';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="container" style={{ maxWidth: 520, textAlign: 'center', paddingTop: 'clamp(60px, 14vh, 140px)' }}>
      <h1 style={{ fontSize: 36 }}>Something went wrong</h1>
      <p className="muted">We could not load this page. Your data is safe. Please try again.</p>
      {error.digest ? <p className="faint" style={{ fontSize: 12 }}>Reference: {error.digest}</p> : null}
      <button className="btn btn-primary" onClick={reset}>Try again</button>
    </div>
  );
}
