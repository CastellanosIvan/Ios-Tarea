import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { Product } from '../types';

export function getProductDeepLink(product: Product): string {
  const params = new URLSearchParams({
    p: product.price.toFixed(2),
    t: product.title.slice(0, 60),
    c: product.category,
  });
  return `mercadito://product/${product.id}?${params.toString()}`;
}

export interface ParsedMercaditoCode {
  productId?: number;
  title?: string;
  priceUSD?: number;
  category?: string;
}

export function parseMercaditoCode(raw: string): ParsedMercaditoCode | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.toLowerCase().startsWith('mercadito://product/')) {
    try {
      const normalized = trimmed.replace(/^mercadito:\/\//i, 'https://');
      const url = new URL(normalized);
      const idStr = url.pathname.replace(/^\//, '').split('/')[0];
      const productId = /^\d+$/.test(idStr) ? Number(idStr) : undefined;
      const p = url.searchParams.get('p');
      const priceUSD = p !== null && !Number.isNaN(Number(p)) ? Number(p) : undefined;
      const title = url.searchParams.get('t') || undefined;
      const category = url.searchParams.get('c') || undefined;
      if (productId !== undefined) {
        return { productId, title, priceUSD, category };
      }
    } catch {
      // ignore invalid URL
    }
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const prodParam = url.searchParams.get('product');
      if (prodParam && /^\d+$/.test(prodParam)) {
        return {
          productId: Number(prodParam),
        };
      }
    } catch {
      // ignore invalid URL
    }
  }

  if (/^\d{1,6}$/.test(trimmed)) {
    return {
      productId: Number(trimmed),
    };
  }

  return null;
}

export async function generateQRDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111111',
      light: '#ffffff',
    },
  });
}

export function scanQRFromImageData(imageData: ImageData): string | null {
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });
  return result?.data ?? null;
}
