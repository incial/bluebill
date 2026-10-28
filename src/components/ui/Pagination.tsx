import { LinkButton } from './Button';

function hrefFor(basePath: string, params: Record<string, string | undefined>, page: number): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  if (page > 1) search.set('page', String(page));
  const qs = search.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/** Previous / next links plus the visible range. Pure server component: the page number is in the URL. */
export function Pagination({ basePath, params, page, pageSize, total }: { basePath: string; params: Record<string, string | undefined>; page: number; pageSize: number; total: number }) {
  if (total <= pageSize && page === 1) return null;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  return (
    <div className="row-between" style={{ padding: '14px 18px', borderTop: '1px solid var(--border)' }}>
      <span className="muted" style={{ fontSize: 13 }}>
        {first}–{last} of {total}
      </span>
      <div className="row">
        {page > 1 ? <LinkButton small href={hrefFor(basePath, params, page - 1)}>← Previous</LinkButton> : null}
        <span className="faint" style={{ fontSize: 12 }}>Page {page} of {pages}</span>
        {page < pages ? <LinkButton small href={hrefFor(basePath, params, page + 1)}>Next →</LinkButton> : null}
      </div>
    </div>
  );
}

