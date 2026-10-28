'use client';

import { Button } from '../ui/Button';

export function PrintButton() {
  return <Button small variant="primary" onClick={() => window.print()}>Print / Save as PDF</Button>;
}
