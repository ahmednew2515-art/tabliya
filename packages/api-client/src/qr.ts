'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function useQr(text: string) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (text) void QRCode.toDataURL(text, { margin: 1, width: 320, errorCorrectionLevel: 'M' }).then(setSrc);
  }, [text]);
  return src;
}
