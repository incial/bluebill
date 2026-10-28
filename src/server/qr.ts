import QRCode from 'qrcode';

/** Exact rupee string for UPI (integer maths, no floating point): 118000 -> "1180.00". */
export function upiAmount(paise: number): string {
  return `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, '0')}`;
}

export function upiUri(seller: { upi: string; accountName: string; name: string }, paise: number, note: string): string {
  const params = new URLSearchParams({ pa: seller.upi, pn: seller.accountName || seller.name, am: upiAmount(paise), cu: 'INR', tn: note });
  return `upi://pay?${params.toString()}`;
}

/** An inline SVG QR code for the payment, or null when the seller has not set a UPI id. */
export async function paymentQrSvg(seller: { upi: string; accountName: string; name: string }, paise: number, note: string): Promise<string | null> {
  if (!seller.upi.trim()) return null;
  return QRCode.toString(upiUri(seller, paise, note), { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
}
