import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Product } from '../types';
import { convertUSDToMXN, formatMXN } from '../utils/shopLogic';
import {
  parseMercaditoCode,
  scanQRFromImageData,
} from '../utils/codeGenerator';
import { Camera, Search, Plus, Check, RefreshCw, Image as ImageIcon, QrCode } from 'lucide-react';

interface ScannerViewProps {
  products: Product[];
  exchangeRate: number;
  onAddToCart: (p: Product) => void;
  onSelectProduct?: (p: Product) => void;
}

export const ScannerView: React.FC<ScannerViewProps> = ({
  products,
  exchangeRate,
  onAddToCart,
  onSelectProduct,
}) => {
  const [qrInput, setQrInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [foundCatalogProduct, setFoundCatalogProduct] = useState<Product | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [hasCameraPermission, setHasCameraPermission] = useState<boolean | null>(null);
  const [added, setAdded] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastScannedRef = useRef<string>('');

  const handleLookup = useCallback(
    async (codeToLookup: string) => {
      const code = codeToLookup.trim();
      if (!code) return;

      setIsSearching(true);
      setErrorMessage(null);
      setFoundCatalogProduct(null);

      // Verificar si es un código QR generado por Mercadito (mercadito://product/... o ?product=...)
      const parsed = parseMercaditoCode(code);
      if (parsed && parsed.productId !== undefined) {
        const match = products.find((p) => p.id === parsed.productId);

        if (match) {
          setFoundCatalogProduct(match);
          setIsSearching(false);
          return;
        }

        if (parsed.title) {
          setFoundCatalogProduct({
            id: parsed.productId,
            title: parsed.title,
            price: parsed.priceUSD ?? 39 / exchangeRate,
            description: `Producto compartido vía código QR de Mercadito (#${parsed.productId})`,
            category: parsed.category || 'general',
            image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop&q=80',
          });
          setIsSearching(false);
          return;
        }
      }

      setErrorMessage('Código QR no reconocido en el catálogo de Mercadito.');
      setIsSearching(false);
    },
    [products, exchangeRate]
  );

  // Iniciar/Detener cámara y leer códigos QR en tiempo real
  useEffect(() => {
    let stream: MediaStream | null = null;
    let rafId = 0;
    let active = true;

    const scanFrame = async () => {
      if (!active || !videoRef.current || !canvasRef.current) return;
      const video = videoRef.current;
      if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
        const canvas = canvasRef.current;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

          // Native BarcodeDetector solo para QR
          if ('BarcodeDetector' in window) {
            try {
              const Detector = (window as unknown as {
                BarcodeDetector: new (opts: { formats: string[] }) => {
                  detect: (img: HTMLCanvasElement) => Promise<Array<{ rawValue: string }>>;
                };
              }).BarcodeDetector;
              const detector = new Detector({
                formats: ['qr_code'],
              });
              const codes = await detector.detect(canvas);
              if (codes.length > 0 && codes[0].rawValue && codes[0].rawValue !== lastScannedRef.current) {
                lastScannedRef.current = codes[0].rawValue;
                setQrInput(codes[0].rawValue);
                setCameraActive(false);
                void handleLookup(codes[0].rawValue);
                return;
              }
            } catch {
              // fallback a jsQR
            }
          }

          // Fallback universal con jsQR
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = scanQRFromImageData(imageData);
          if (decoded && decoded !== lastScannedRef.current) {
            lastScannedRef.current = decoded;
            setQrInput(decoded);
            setCameraActive(false);
            void handleLookup(decoded);
            return;
          }
        }
      }
      rafId = requestAnimationFrame(scanFrame);
    };

    if (cameraActive) {
      lastScannedRef.current = '';
      navigator.mediaDevices
        ?.getUserMedia({ video: { facingMode: 'environment' } })
        .then((s) => {
          stream = s;
          setHasCameraPermission(true);
          if (videoRef.current) {
            videoRef.current.srcObject = s;
          }
          rafId = requestAnimationFrame(scanFrame);
        })
        .catch(() => {
          setHasCameraPermission(false);
          setCameraActive(false);
        });
    }

    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [cameraActive, handleLookup]);

  const handleImageUploadScan = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = scanQRFromImageData(imageData);
      if (decoded) {
        setQrInput(decoded);
        void handleLookup(decoded);
      } else {
        setErrorMessage('No se detectó ningún código QR válido en la imagen.');
      }
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  };

  const handleAddCatalogProduct = () => {
    if (!foundCatalogProduct) return;
    onAddToCart(foundCatalogProduct);
    setAdded(true);
    setTimeout(() => {
      setAdded(false);
    }, 1800);
  };

  const sampleQRCodes = [
    { code: 'mercadito://product/101', label: 'Bolso Tote en Cuero' },
    { code: 'mercadito://product/102', label: 'Reloj Bauhaus' },
    { code: 'mercadito://product/104', label: 'Altavoz Nogal' },
    { code: 'mercadito://product/107', label: 'Auriculares Grafito' },
  ];

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-8">
      <div className="text-center space-y-2">
        <p className="text-xs uppercase tracking-widest text-stone-500 font-medium">
          Sensor de Cámara & Código QR
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-stone-900 dark:text-stone-100">
          Escáner de Código QR
        </h2>
        <p className="text-xs text-stone-500 max-w-md mx-auto">
          Escanea códigos QR generados por Mercadito desde la cámara, desde una imagen o ingresando el enlace QR del producto.
        </p>
      </div>

      {/* Camera / Viewfinder Box */}
      <div className="relative bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 p-6 flex flex-col items-center justify-center overflow-hidden">
        <canvas ref={canvasRef} className="hidden" />
        {cameraActive ? (
          <div className="relative w-full aspect-video max-w-md bg-black rounded-lg overflow-hidden flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
              <div className="w-44 h-44 border-2 border-stone-100/75 rounded-xl relative overflow-hidden">
                <div className="absolute left-0 right-0 h-[2px] bg-stone-100/90 shadow-[0_0_8px_rgba(255,255,255,0.8)] animate-pulse top-1/2 -translate-y-1/2" />
              </div>
              <span className="text-[11px] text-white/90 mt-2 bg-black/50 px-2 py-0.5 rounded">
                Apunta hacia el código QR
              </span>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-md py-10 px-6 flex flex-col items-center text-center bg-stone-50 dark:bg-stone-950/50 rounded-lg border border-dashed border-stone-200 dark:border-stone-800">
            <QrCode className="w-8 h-8 text-stone-400 mb-3" />
            <h3 className="text-xs font-semibold text-stone-800 dark:text-stone-200">
              Lectura QR en tiempo real
            </h3>
            <p className="text-[11px] text-stone-500 max-w-xs mt-1 mb-4">
              Activa la cámara, sube una imagen con QR o introduce manualmente el enlace QR del producto.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                onClick={() => setCameraActive(true)}
                className="px-4 py-2 text-xs font-medium text-stone-900 dark:text-stone-100 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-700 rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Iniciar visor de cámara</span>
              </button>
              <label className="px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-300 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-700 rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Leer QR desde imagen</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUploadScan}
                  className="hidden"
                />
              </label>
            </div>
            {hasCameraPermission === false && (
              <p className="text-[11px] text-stone-500 mt-2">
                Permiso de cámara no disponible. Puedes usar una imagen QR o los enlaces de prueba.
              </p>
            )}
          </div>
        )}

        {cameraActive && (
          <button
            onClick={() => setCameraActive(false)}
            className="mt-4 text-xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 transition-colors cursor-pointer"
          >
            Cerrar cámara
          </button>
        )}
      </div>

      {/* Manual Input Form */}
      <div className="bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 p-6 space-y-4">
        <label htmlFor="qr-input" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
          Entrada manual de enlace o ID de código QR
        </label>
        <div className="flex gap-2">
          <input
            id="qr-input"
            type="text"
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleLookup(qrInput);
            }}
            placeholder="Ejemplo: mercadito://product/101 o 101"
            className="flex-1 px-3.5 py-2 text-xs bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-md focus:outline-none focus:ring-1 focus:ring-stone-400 font-mono text-stone-900 dark:text-stone-100"
          />
          <button
            onClick={() => handleLookup(qrInput)}
            disabled={isSearching || !qrInput.trim()}
            className="px-4 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 rounded-md disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            {isSearching ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            <span>Buscar</span>
          </button>
        </div>

        <div className="pt-2">
          <p className="text-[11px] text-stone-400 dark:text-stone-500 mb-2">
            Códigos QR de prueba:
          </p>
          <div className="flex flex-wrap gap-2">
            {sampleQRCodes.map((item) => (
              <button
                key={item.code}
                onClick={() => {
                  setQrInput(item.code);
                  handleLookup(item.code);
                }}
                className="text-xs px-2.5 py-1 rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors cursor-pointer"
              >
                <span className="font-mono text-[10px] text-stone-400 mr-1.5">{item.code}</span>
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {errorMessage && (
          <div className="p-3 text-xs text-stone-700 dark:text-stone-300 bg-stone-100 dark:bg-stone-800/80 rounded-md border border-stone-200 dark:border-stone-700">
            {errorMessage}
          </div>
        )}
      </div>

      {/* Found Mercadito Catalog Product */}
      {foundCatalogProduct && (
        <div className="bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fade-in">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 bg-stone-50 dark:bg-stone-950 rounded-lg p-1 border border-stone-100 dark:border-stone-800 flex items-center justify-center shrink-0">
              <img
                src={foundCatalogProduct.image}
                alt={foundCatalogProduct.title}
                className="max-h-full max-w-full object-contain"
              />
            </div>

            <div className="space-y-1">
              <span className="text-[10px] font-mono text-stone-400 dark:text-stone-500">
                QR MERCADITO · REF #{foundCatalogProduct.id}
              </span>
              <h4 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                {foundCatalogProduct.title}
              </h4>
              <p className="text-xs text-stone-500">
                <span className="font-semibold text-stone-900 dark:text-stone-100">
                  {formatMXN(convertUSDToMXN(foundCatalogProduct.price, exchangeRate))}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onSelectProduct && (
              <button
                onClick={() => onSelectProduct(foundCatalogProduct)}
                className="px-3 py-2 text-xs font-medium rounded-md border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                Ver detalle
              </button>
            )}
            <button
              onClick={handleAddCatalogProduct}
              className={`px-4 py-2 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 cursor-pointer ${
                added
                  ? 'bg-stone-800 text-stone-100 dark:bg-stone-100 dark:text-stone-900'
                  : 'bg-stone-900 text-stone-50 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200'
              }`}
            >
              {added ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Agregado</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
