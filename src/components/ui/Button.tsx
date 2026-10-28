import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

type Variant = 'default' | 'primary' | 'danger' | 'ghost';

interface Common {
  variant?: Variant;
  small?: boolean;
  className?: string;
  children: ReactNode;
}

const classes = (variant: Variant, small: boolean | undefined, className?: string) =>
  cx('btn', variant === 'primary' && 'btn-primary', variant === 'danger' && 'btn-danger', variant === 'ghost' && 'btn-ghost', small && 'btn-sm', className);

export function Button({ variant = 'default', small, className, children, type = 'button', ...rest }: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={classes(variant, small, className)} {...rest}>
      {children}
    </button>
  );
}

export function LinkButton({ href, variant = 'default', small, className, children, download }: Common & { href: string; download?: boolean }) {
  // Downloads and API URLs are plain anchors; pages use client-side navigation.
  if (download || href.startsWith('/api/')) {
    return (
      <a href={href} className={classes(variant, small, className)} {...(download ? { download: '' } : {})}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={classes(variant, small, className)}>
      {children}
    </Link>
  );
}
