import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

export function QrCode({ value, className = '' }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(value, { margin: 1, width: 480, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
      .then((url) => !cancelled && setSrc(url))
      .catch(() => setSrc(null));
    return () => {
      cancelled = true;
    };
  }, [value]);
  return <div className={`qr ${className}`}>{src && <img src={src} alt={`QR code for ${value}`} />}</div>;
}
