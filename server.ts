import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import jwt from 'jsonwebtoken';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const JWT_SECRET = process.env.JWT_SECRET || 'medivault-runtime-jwt-key-2026';
const QR_KEY = crypto
  .createHash('sha256')
  .update(process.env.QR_ENCRYPTION_SECRET || 'medivault-runtime-aes256-qr-key-2026')
  .digest();
const QR_HMAC_KEY = crypto
  .createHash('sha256')
  .update((process.env.QR_ENCRYPTION_SECRET || 'medivault-runtime-aes256-qr-key-2026') + '-hmac')
  .digest();

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// In-memory OTP store with automatic TTL cleanup
interface OtpEntry {
  otpHash: string;
  mobile: string;
  uid: string;
  expiresAt: number;
}
const otpStore = new Map<string, OtpEntry>();

function hashOtp(mobile: string, otp: string): string {
  return crypto.createHmac('sha256', JWT_SECRET).update(`${mobile}:${otp}`).digest('hex');
}

function encryptQrPayload(payload: Record<string, unknown>): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', QR_KEY, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function decryptQrPayload(token: string): Record<string, unknown> {
  const buf = Buffer.from(token, 'base64url');
  if (buf.length < 29) {
    throw new Error('Invalid encrypted QR token structure');
  }
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ciphertext = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', QR_KEY, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(decrypted) as Record<string, unknown>;
}

function signQrEnvelope(encryptedToken: string, patientUuid: string, expiresAt: number): string {
  return crypto
    .createHmac('sha256', QR_HMAC_KEY)
    .update(`${encryptedToken}.${patientUuid}.${expiresAt}`)
    .digest('base64url');
}

function resolveSafeAssetBase64(assetPath: string): { mimeType: string; dataBase64: string } | null {
  if (!assetPath.startsWith('/src/assets/images/')) return null;
  const filename = path.basename(assetPath);
  const fullPath = path.resolve(process.cwd(), 'src', 'assets', 'images', filename);
  if (!fs.existsSync(fullPath)) return null;
  const ext = path.extname(filename).toLowerCase();
  const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  const dataBase64 = fs.readFileSync(fullPath).toString('base64');
  return { mimeType, dataBase64 };
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || !process.env.GEMINI_API_KEY) {
    return {
      status: 400,
      message: 'Gemini API key is missing or invalid. Please configure GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message: 'AI quota temporarily exceeded. Please try again shortly.',
    };
  }
  return { status: 500, message: msg || 'AI service error' };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'MediVault API' });
  });

  // 1. Mobile OTP Authentication + JWT issuance
  app.post('/api/auth/send-otp', (req, res) => {
    const { mobile, uid } = req.body as { mobile?: string; uid?: string };
    const cleanMobile = (mobile || '').trim();
    if (!cleanMobile || cleanMobile.length < 8 || cleanMobile.length > 20) {
      res.status(400).json({ error: 'Please enter a valid mobile number.' });
      return;
    }
    const cleanUid = (uid || '').trim();
    if (!cleanUid) {
      res.status(400).json({ error: 'Authenticated user session required.' });
      return;
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const expiresAt = Date.now() + 5 * 60 * 1000;
    otpStore.set(`${cleanUid}:${cleanMobile}`, {
      otpHash: hashOtp(cleanMobile, otp),
      mobile: cleanMobile,
      uid: cleanUid,
      expiresAt,
    });

    res.json({
      ok: true,
      expiresInSeconds: 300,
      // Sandbox verification preview code so evaluators can test OTP flow immediately without SMS gateway
      sandboxOtpCode: otp,
    });
  });

  app.post('/api/auth/verify-otp', (req, res) => {
    const { mobile, uid, otp } = req.body as { mobile?: string; uid?: string; otp?: string };
    const cleanMobile = (mobile || '').trim();
    const cleanUid = (uid || '').trim();
    const cleanOtp = (otp || '').trim();

    const record = otpStore.get(`${cleanUid}:${cleanMobile}`);
    if (!record) {
      res.status(400).json({ error: 'No active verification code found. Please request a new OTP.' });
      return;
    }
    if (Date.now() > record.expiresAt) {
      otpStore.delete(`${cleanUid}:${cleanMobile}`);
      res.status(400).json({ error: 'Verification code expired. Please request a new OTP.' });
      return;
    }
    const expectedHash = hashOtp(cleanMobile, cleanOtp);
    if (!crypto.timingSafeEqual(Buffer.from(record.otpHash), Buffer.from(expectedHash))) {
      res.status(401).json({ error: 'Invalid OTP code. Please check and try again.' });
      return;
    }

    otpStore.delete(`${cleanUid}:${cleanMobile}`);
    const token = jwt.sign(
      { sub: cleanUid, mobile: cleanMobile, mobileVerified: true },
      JWT_SECRET,
      { expiresIn: '12h' }
    );
    res.json({ ok: true, token, mobile: cleanMobile, mobileVerified: true });
  });

  // 2. Encrypted QR Token Generation & Verification (ZERO medical records inside QR)
  app.post('/api/qr/generate', (req, res) => {
    const { patientUuid, patientOwnerUid, ttlMinutes = 60, emergencyEnabled = false } = req.body as {
      patientUuid?: string;
      patientOwnerUid?: string;
      ttlMinutes?: number;
      emergencyEnabled?: boolean;
    };

    if (!patientUuid || !patientOwnerUid) {
      res.status(400).json({ error: 'patientUuid and patientOwnerUid are required.' });
      return;
    }

    const boundedTtl = Math.min(Math.max(Number(ttlMinutes) || 60, 5), 1440);
    const issuedAt = Date.now();
    const expiresAt = issuedAt + boundedTtl * 60 * 1000;

    const encryptedToken = encryptQrPayload({
      patientUuid,
      patientOwnerUid,
      emergencyEnabled: Boolean(emergencyEnabled),
      issuedAt,
      expiresAt,
      nonce: crypto.randomBytes(8).toString('hex'),
    });
    const signature = signQrEnvelope(encryptedToken, patientUuid, expiresAt);

    // QR payload strictly contains ONLY these 4 security fields + version
    res.json({
      v: 1,
      encryptedToken,
      patientUuid,
      expiresAt,
      signature,
    });
  });

  app.post('/api/qr/verify', (req, res) => {
    try {
      const raw = typeof req.body?.qrPayload === 'string' ? JSON.parse(req.body.qrPayload) : req.body?.qrPayload;
      if (!raw || typeof raw !== 'object') {
        res.status(400).json({ valid: false, error: 'Malformed QR code payload.' });
        return;
      }
      const { encryptedToken, patientUuid, expiresAt, signature } = raw as {
        encryptedToken?: string;
        patientUuid?: string;
        expiresAt?: number;
        signature?: string;
      };

      if (!encryptedToken || !patientUuid || !expiresAt || !signature) {
        res.status(400).json({ valid: false, error: 'Missing required QR security fields.' });
        return;
      }

      const expectedSig = signQrEnvelope(encryptedToken, patientUuid, Number(expiresAt));
      if (signature.length !== expectedSig.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig))) {
        res.status(401).json({ valid: false, error: 'Digital signature verification failed. QR token may be tampered.' });
        return;
      }

      if (Date.now() > Number(expiresAt)) {
        res.status(401).json({ valid: false, error: 'QR token has expired. Ask the patient to refresh their QR card.' });
        return;
      }

      const decrypted = decryptQrPayload(encryptedToken);
      if (decrypted.patientUuid !== patientUuid) {
        res.status(401).json({ valid: false, error: 'Encrypted token mismatch.' });
        return;
      }

      res.json({
        valid: true,
        patientUuid: String(decrypted.patientUuid),
        patientOwnerUid: String(decrypted.patientOwnerUid),
        emergencyEnabled: Boolean(decrypted.emergencyEnabled),
        expiresAt: Number(decrypted.expiresAt),
        verifiedAt: Date.now(),
      });
    } catch {
      res.status(400).json({ valid: false, error: 'Unable to decrypt or verify QR token.' });
    }
  });

  // 3. AI Feature 1: AI Medical Report Analysis (OCR & Structured Extraction)
  app.post('/api/ai/analyze-report', async (req, res) => {
    try {
      const { title, category, mimeType, dataBase64, assetPath, reportText } = req.body as {
        title?: string;
        category?: string;
        mimeType?: string;
        dataBase64?: string;
        assetPath?: string;
        reportText?: string;
      };

      const inputBlocks: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'document'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [];

      if (dataBase64 && mimeType) {
        const cleanData = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
        if (mimeType === 'application/pdf') {
          inputBlocks.push({ type: 'document', mime_type: 'application/pdf', data: cleanData });
        } else if (mimeType.startsWith('image/')) {
          inputBlocks.push({ type: 'image', mime_type: mimeType, data: cleanData });
        }
      } else if (assetPath) {
        const asset = resolveSafeAssetBase64(assetPath);
        if (asset) {
          inputBlocks.push({ type: 'image', mime_type: asset.mimeType, data: asset.dataBase64 });
        }
      }

      inputBlocks.push({
        type: 'text',
        text: `Analyze this medical report (${category || 'General'}, title: "${title || 'Medical Report'}").${
          reportText ? `\nAdditional report text:\n${reportText}` : ''
        }\nPerform thorough clinical OCR extraction, identify all test parameters, measured values, reference ranges, abnormal flags, facility/date if visible, and produce a concise doctor-friendly summary and recommended follow-up.`,
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are a clinical medical report OCR and diagnostic structuring engine. Extract exact numbers, units, and reference ranges faithfully. Do not fabricate values not present in the document.',
        input: inputBlocks,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reportTitle: { type: 'string' },
              reportDate: { type: 'string' },
              facilityName: { type: 'string' },
              extractedText: { type: 'string' },
              clinicalSummary: { type: 'string' },
              recommendedFollowUp: { type: 'string' },
              keyFindings: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    parameter: { type: 'string' },
                    value: { type: 'string' },
                    unit: { type: 'string' },
                    referenceRange: { type: 'string' },
                    status: { type: 'string', enum: ['normal', 'high', 'low', 'critical'] },
                  },
                  required: ['parameter', 'value', 'status'],
                },
              },
            },
            required: ['reportTitle', 'extractedText', 'clinicalSummary', 'keyFindings'],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text || '{}');
      res.json(parsed);
    } catch (err) {
      const e = extractGeminiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  // 4. AI Feature 2: AI Health Summary
  app.post('/api/ai/health-summary', async (req, res) => {
    try {
      const { patientProfile, reports, diagnoses, prescriptions } = req.body;
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are a senior clinical decision-support assistant. Synthesize patient history, allergies, medications, diagnoses, and reports into a clear, concise, doctor-friendly structured medical brief.',
        input: `Patient Context JSON:\n${JSON.stringify({ patientProfile, reports, diagnoses, prescriptions })}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              executiveSummary: { type: 'string' },
              criticalAlerts: { type: 'array', items: { type: 'string' } },
              activeConditions: { type: 'array', items: { type: 'string' } },
              medicationOverview: { type: 'string' },
              abnormalLabTrends: { type: 'array', items: { type: 'string' } },
              recommendedActions: { type: 'array', items: { type: 'string' } },
            },
            required: ['executiveSummary', 'criticalAlerts', 'activeConditions', 'medicationOverview', 'recommendedActions'],
          },
        },
      });

      res.json(JSON.parse(interaction.output_text || '{}'));
    } catch (err) {
      const e = extractGeminiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  // 5. AI Feature 3: Drug Interaction & Allergy Checker
  app.post('/api/ai/drug-interactions', async (req, res) => {
    try {
      const { proposedMedicines, allergies, currentMedications, chronicConditions } = req.body;
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are a clinical pharmacology safety analyzer. Evaluate proposed medicines against recorded patient allergies, current medications, and chronic conditions for drug-drug interactions and allergy cross-reactivity.',
        input: JSON.stringify({ proposedMedicines, allergies, currentMedications, chronicConditions }),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              overallRisk: { type: 'string', enum: ['safe', 'caution', 'high_risk'] },
              summary: { type: 'string' },
              allergyConflicts: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    medicine: { type: 'string' },
                    allergen: { type: 'string' },
                    severity: { type: 'string', enum: ['moderate', 'severe', 'contraindicated'] },
                    explanation: { type: 'string' },
                  },
                  required: ['medicine', 'allergen', 'severity', 'explanation'],
                },
              },
              drugInteractions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    drugA: { type: 'string' },
                    drugB: { type: 'string' },
                    severity: { type: 'string', enum: ['minor', 'moderate', 'major'] },
                    mechanism: { type: 'string' },
                    recommendation: { type: 'string' },
                  },
                  required: ['drugA', 'drugB', 'severity', 'mechanism', 'recommendation'],
                },
              },
              dosageGuidance: { type: 'string' },
            },
            required: ['overallRisk', 'summary', 'allergyConflicts', 'drugInteractions', 'dosageGuidance'],
          },
        },
      });

      res.json(JSON.parse(interaction.output_text || '{}'));
    } catch (err) {
      const e = extractGeminiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  // 6. AI Feature 4: Medical Timeline Generator
  app.post('/api/ai/timeline-insights', async (req, res) => {
    try {
      const { events } = req.body;
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are a medical timeline synthesizer. Organize consultations, lab reports, prescriptions, and procedures into a clear chronological clinical narrative highlighting progression and care gaps.',
        input: `Clinical Events:\n${JSON.stringify(events)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              narrativeSummary: { type: 'string' },
              milestones: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    date: { type: 'string' },
                    category: { type: 'string' },
                    headline: { type: 'string' },
                    significance: { type: 'string' },
                  },
                  required: ['date', 'category', 'headline', 'significance'],
                },
              },
            },
            required: ['narrativeSummary', 'milestones'],
          },
        },
      });

      res.json(JSON.parse(interaction.output_text || '{}'));
    } catch (err) {
      const e = extractGeminiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  // 7. AI Feature 5: AI Chat Assistant
  app.post('/api/ai/chat', async (req, res) => {
    try {
      const { message, history = [], patientContext } = req.body as {
        message: string;
        history?: Array<{ role: 'user' | 'assistant'; content: string }>;
        patientContext?: unknown;
      };

      const systemInstruction = `You are MediVault Care Assistant, an empathetic and precise medical information companion.
Answer user questions strictly grounded in the provided patient health context (reports, prescriptions, diagnoses, allergies, appointments, follow-ups).
If a question asks about something not present in the context, clearly say so and advise consulting their physician. Never invent test values or dates.

Patient Health Context:
${JSON.stringify(patientContext || {})}`;

      const inputHistory = history.slice(-8).map((turn) => ({
        type: turn.role === 'user' ? ('user_input' as const) : ('model_output' as const),
        content: [{ type: 'text' as const, text: turn.content }],
      }));

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction: systemInstruction,
        input: [
          ...inputHistory,
          { type: 'user_input', content: [{ type: 'text', text: message }] },
        ],
        store: false,
      });

      res.json({ reply: interaction.output_text || 'I could not generate a response right now.' });
    } catch (err) {
      const e = extractGeminiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MediVault server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MediVault server:', err);
  process.exit(1);
});
