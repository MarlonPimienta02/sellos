import React, { useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Check, Copy, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FancyButton } from '@/components/ui/fancy-button';

export interface QRDownloadButtonProps {
  businessId: string;
  businessName: string;
  cardColor?: string;
}

export const QRDownloadButton: React.FC<QRDownloadButtonProps> = ({
  businessId,
  businessName,
  cardColor = '#151515',
}) => {
  const qrContainerRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?negocio=${encodeURIComponent(businessId)}`
      : `https://selloclub.app/?negocio=${encodeURIComponent(businessId)}`;

  const handleDownloadPNG = () => {
    const canvas = qrContainerRef.current?.querySelector('canvas');
    if (!canvas) return;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = 720;
    outCanvas.height = 900;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

    ctx.fillStyle = cardColor;
    ctx.fillRect(0, 0, outCanvas.width, 160);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(businessName || 'SelloClub', outCanvas.width / 2, 82);

    ctx.font = '20px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('Escanea para obtener tu tarjeta de sellos', outCanvas.width / 2, 124);

    ctx.drawImage(canvas, 140, 220, 440, 440);

    ctx.fillStyle = '#0E0E0E';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('Regístrate con tu nombre y teléfono', outCanvas.width / 2, 740);

    ctx.fillStyle = '#52525B';
    ctx.font = '18px monospace';
    ctx.fillText(shareUrl, outCanvas.width / 2, 785);

    const pngUrl = outCanvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = pngUrl;
    const safeSlug = (businessName || businessId)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    link.download = `qr-selloclub-${safeSlug}.png`;
    link.click();
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#111113] p-6">
        <div
          ref={qrContainerRef}
          className="rounded-xl bg-white p-4 border border-white/20 shadow-[0_0_24px_rgba(47,107,255,0.18)]"
        >
          <QRCodeCanvas
            value={shareUrl}
            size={200}
            level="H"
            includeMargin={false}
            fgColor="#0E0E0E"
            bgColor="#FFFFFF"
          />
        </div>
        <p className="mt-3 text-xs text-[#8C8C8C] text-center break-all font-mono-tabular">
          {shareUrl}
        </p>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <FancyButton type="button" onClick={handleDownloadPNG} className="flex-1">
          <Download className="h-4 w-4" />
          <span>Descargar QR (PNG)</span>
        </FancyButton>
        <Button type="button" variant="outline" onClick={() => void handleCopyLink()}>
          {copied ? <Check className="h-4 w-4 text-[#7AA2FF]" /> : <Copy className="h-4 w-4" />}
          <span>{copied ? 'Copiado' : 'Copiar enlace'}</span>
        </Button>
      </div>
    </div>
  );
};
