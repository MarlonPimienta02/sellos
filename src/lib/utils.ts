import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrencyCOP(amount: number): string {
  const formatted = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(amount);
  return `${formatted} COP`;
}

const LEGACY_MXN_FEE_MAP: Record<number, number> = {
  299: 69000,
  399: 89000,
  499: 99000,
  599: 119000,
  699: 139000,
  799: 159000,
  899: 179000,
  999: 199000,
};

export function normalizeLegacyFeeToCOP(fee: number): number {
  if (!Number.isFinite(fee) || fee <= 0) return 0;
  if (fee >= 5000) return Math.round(fee);
  if (LEGACY_MXN_FEE_MAP[fee]) return LEGACY_MXN_FEE_MAP[fee];
  return Math.max(20000, Math.round((fee * 200) / 1000) * 1000);
}

export function normalizeLegacyTicketToCOP(ticket: unknown, fallback: number): number {
  if (ticket === undefined || ticket === null || ticket === '') return fallback;
  const num = Number(ticket);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  if (num >= 2000) return Math.round(num);
  return Math.max(5000, Math.round((num * 200) / 500) * 500);
}

const RASTER_DATA_URI_RE =
  /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;
const MAX_LOGO_DATA_URI_LENGTH = 62000;

export function sanitizeImageUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  if (trimmed.length <= 65000 && RASTER_DATA_URI_RE.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export async function compressLogoFileToDataUrl(file: File): Promise<string> {
  const validMime = /^image\/(png|jpeg|jpg|webp)$/i.test(file.type);
  const validExt = /\.(png|jpe?g|webp)$/i.test(file.name);
  if (!validMime && !validExt) {
    throw new Error('Formato no compatible. Sube una imagen PNG, JPG o WebP.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('La imagen es demasiado pesada (máximo 10 MB).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo leer la imagen seleccionada.'));
      }
    };
    reader.onerror = () => reject(new Error('Error al leer el archivo de imagen.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
    el.src = rawDataUrl;
  });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo procesar la imagen en este navegador.');
  }

  const attempts: Array<{ maxSide: number; mime: string; quality?: number }> = [
    { maxSide: 192, mime: 'image/png' },
    { maxSide: 160, mime: 'image/png' },
    { maxSide: 128, mime: 'image/png' },
    { maxSide: 192, mime: 'image/webp', quality: 0.86 },
    { maxSide: 160, mime: 'image/webp', quality: 0.78 },
    { maxSide: 160, mime: 'image/jpeg', quality: 0.84 },
    { maxSide: 128, mime: 'image/jpeg', quality: 0.74 },
  ];

  const srcWidth = Math.max(1, img.naturalWidth || img.width || 192);
  const srcHeight = Math.max(1, img.naturalHeight || img.height || 192);

  for (const attempt of attempts) {
    const scale = Math.min(1, attempt.maxSide / Math.max(srcWidth, srcHeight));
    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    if (attempt.mime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);
    const out = canvas.toDataURL(attempt.mime, attempt.quality);
    if (out.length <= MAX_LOGO_DATA_URI_LENGTH && RASTER_DATA_URI_RE.test(out)) {
      return out;
    }
  }

  throw new Error('No se pudo optimizar el logo para guardarlo. Intenta con una imagen más simple.');
}

function cryptoRandomHex(length: number): string {
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function createSafeId(prefix = 'id'): string {
  const random = cryptoRandomHex(4);
  const stamp = Date.now().toString(36);
  return `${prefix}_${stamp}_${random}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function generateReferralCode(name: string, id: string): string {
  const cleanPrefix = (name || 'SC')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4) || 'CLUB';
  const suffix = id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-4) || '0001';
  return `${cleanPrefix}-${suffix}`;
}

export function generateCouponCode(businessId: string, cardId: string): string {
  const bizTag = businessId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-3) || 'SC';
  const cardTag = cardId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-3) || '00';
  const rand = cryptoRandomHex(3).toUpperCase().slice(0, 4);
  return `CUP-${bizTag}${cardTag}-${rand}`;
}

const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export function getDayNameEs(dayIndex: number): string {
  return DAY_NAMES[dayIndex] ?? 'Sábado';
}

export function formatShortDateEs(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeEs(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
