import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, FileImage, QrCode, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { verifyQrEnvelope } from '../services/api';
import type { EmergencyCard } from '../types/medivault';
import { fetchEmergencyCard } from '../services/medivaultDb';

interface QrScannerPanelProps {
  onVerifiedScan: (result: {
    patientUuid: string;
    patientOwnerUid: string;
    emergencyEnabled: boolean;
    emergencyCard: EmergencyCard | null;
  }) => Promise<void>;
  sampleQrString?: string;
}

export const QrScannerPanel: React.FC<QrScannerPanelProps> = ({
  onVerifiedScan,
  sampleQrString,
}) => {
  const [tokenInput, setTokenInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [verifying, setVerifying] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const processQrPayload = async (rawText: string) => {
    setErrorMsg('');
    setStatusMsg('Verifying digital signature & decrypting QR token...');
    setVerifying(true);
    try {
      const verified = await verifyQrEnvelope(rawText.trim());
      let emergencyCard: EmergencyCard | null = null;
      if (verified.emergencyEnabled) {
        try {
          emergencyCard = await fetchEmergencyCard(verified.patientUuid);
        } catch {
          emergencyCard = null;
        }
      }
      setStatusMsg(`Verified Patient UUID ${verified.patientUuid}. Sending consent handshake...`);
      await onVerifiedScan({
        patientUuid: verified.patientUuid,
        patientOwnerUid: verified.patientOwnerUid,
        emergencyEnabled: verified.emergencyEnabled,
        emergencyCard,
      });
      setStatusMsg(`Consent check completed for ${verified.patientUuid}.`);
    } catch (err) {
      setStatusMsg('');
      setErrorMsg(err instanceof Error ? err.message : 'Invalid QR token.');
    } finally {
      setVerifying(false);
    }
  };

  const startCamera = async () => {
    setErrorMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => undefined);
          scanFrame();
        }
      }, 100);
    } catch {
      setErrorMsg('Camera permission unavailable. You can upload a QR PNG image or paste the QR token below.');
    }
  };

  const tryJsQrOnRegion = (
    img: HTMLImageElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    maxDim: number,
    binarize = false
  ): string | null => {
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));
    const pad = 24;
    const canvas = document.createElement('canvas');
    canvas.width = dw + pad * 2;
    canvas.height = dh + pad * 2;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, sx, sy, sw, sh, pad, pad, dw, dh);

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    if (binarize) {
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const v = lum < 135 ? 0 : 255;
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
        d[i + 3] = 255;
      }
    }

    const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
      inversionAttempts: 'attemptBoth',
    });
    return decoded?.data || null;
  };

  const decodeUploadedQrImage = async (img: HTMLImageElement): Promise<string | null> => {
    // 1. Native BarcodeDetector API when supported (Chrome/Edge/Android)
    const DetectorCtor = (window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => {
        detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
      };
    }).BarcodeDetector;
    if (DetectorCtor) {
      try {
        const detector = new DetectorCtor({ formats: ['qr_code'] });
        const found = await detector.detect(img);
        if (found[0]?.rawValue) return found[0].rawValue;
      } catch {
        // fall back to multi-pass jsQR
      }
    }

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;

    // 2. Full image across multiple resolutions + binarized pass
    for (const dim of [1200, 800, 520, 340]) {
      const hit = tryJsQrOnRegion(img, 0, 0, w, h, dim, false);
      if (hit) return hit;
    }
    const binHit = tryJsQrOnRegion(img, 0, 0, w, h, 800, true);
    if (binHit) return binHit;

    // 3. Screenshot crops (center, bottom half, top half, right half) for full-screen mobile screenshots
    const regions: Array<[number, number, number, number]> = [
      [0, Math.floor(h * 0.35), w, Math.ceil(h * 0.65)],
      [0, 0, w, Math.ceil(h * 0.65)],
      [Math.floor(w * 0.15), Math.floor(h * 0.2), Math.ceil(w * 0.7), Math.ceil(h * 0.6)],
      [Math.floor(w * 0.4), 0, Math.ceil(w * 0.6), h],
    ];
    for (const [sx, sy, sw, sh] of regions) {
      for (const dim of [900, 550]) {
        const hit = tryJsQrOnRegion(img, sx, sy, sw, sh, dim, false);
        if (hit) return hit;
      }
    }

    return null;
  };

  const scanFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (code?.data) {
          stopCamera();
          setTokenInput(code.data);
          processQrPayload(code.data);
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('Scanning uploaded QR image...');
    const img = new Image();
    const reader = new FileReader();
    reader.onload = () => {
      img.onload = async () => {
        const decoded = await decodeUploadedQrImage(img);
        if (decoded) {
          setTokenInput(decoded);
          processQrPayload(decoded);
        } else {
          setStatusMsg('');
          setErrorMsg(
            'Could not detect a QR code in this image. Try cropping closer to the QR square, downloading the PNG directly from the Health Card, or clicking "Scan Active Demo Card".'
          );
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-display font-semibold text-lg text-slate-900 dark:text-white">
            Smart Health QR Scanner
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Scan via webcam, upload a QR PNG, or verify a patient&apos;s encrypted QR token.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!cameraActive ? (
            <button
              type="button"
              onClick={startCamera}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5" />
              Scan Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Stop Camera
            </button>
          )}

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors whitespace-nowrap">
            <FileImage className="w-3.5 h-3.5" />
            Upload QR Image
            <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
          </label>

          {sampleQrString && (
            <button
              type="button"
              onClick={() => {
                setTokenInput(sampleQrString);
                processQrPayload(sampleQrString);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" />
              Scan Active Demo Card
            </button>
          )}
        </div>
      </div>

      {cameraActive && (
        <div className="relative rounded-xl overflow-hidden bg-slate-950 max-w-md mx-auto border border-slate-800">
          <video ref={videoRef} className="w-full h-64 object-cover" muted playsInline />
          <canvas ref={canvasRef} className="hidden" />
          <div className="absolute inset-0 pointer-events-none border-2 border-emerald-400/50 m-8 rounded-lg" />
        </div>
      )}

      <div className="space-y-2">
        <label htmlFor="qr-token-paste" className="block text-xs font-medium text-slate-600 dark:text-slate-400">
          Encrypted QR Payload JSON
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            id="qr-token-paste"
            type="text"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder='{"v":1,"encryptedToken":"...","patientUuid":"MV-...","expiresAt":...,"signature":"..."}'
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <button
            type="button"
            disabled={verifying || !tokenInput.trim()}
            onClick={() => processQrPayload(tokenInput)}
            className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {verifying ? 'Verifying...' : 'Verify & Request Consent'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400 font-medium">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
};
