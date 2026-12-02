"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OtpService = void 0;
const crypto_1 = __importDefault(require("crypto"));
const prisma_1 = require("../lib/prisma");
const email_service_1 = require("../lib/email.service");
const memoryOtpStore = new Map();
class OtpService {
    static COOLDOWN_SECONDS = 45;
    static EXPIRY_MINUTES = 5;
    static MAX_ATTEMPTS = 5;
    static memoryKey(identifier, purpose) {
        return `${purpose}:${identifier.toLowerCase().trim()}`;
    }
    /**
     * Hashes an OTP code with SHA-256 and a secret salt
     */
    static hashOtp(otp, identifier) {
        const salt = process.env.OTP_SALT || 'mv-greentech-crm-otp-salt-2026';
        return crypto_1.default.createHmac('sha256', salt).update(`${identifier}:${otp}`).digest('hex');
    }
    /**
     * Generates a cryptographically secure 6-digit OTP
     */
    static generateSecure6DigitCode() {
        const buffer = crypto_1.default.randomBytes(4);
        const num = buffer.readUInt32BE(0);
        const code = 100000 + (num % 900000);
        return code.toString();
    }
    static buildOtpEmailHtml(code, purpose, recipientName) {
        const isReset = purpose === 'PASSWORD_RESET';
        const subject = isReset
            ? `${code} is your MV GREENTECH CRM Password Reset Code`
            : `${code} is your MV GREENTECH CRM Verification Code`;
        const heading = isReset ? 'Password Reset Verification Code' : 'CRM Login Verification Code';
        const description = isReset
            ? 'We received a request to reset your MV GREENTECH CRM account password. Use the 6-digit verification code below to set a new password:'
            : 'Use the 6-digit one-time verification code below to sign in to your MV GREENTECH CRM account:';
        const greeting = recipientName ? `Hello <strong>${recipientName}</strong>,` : 'Hello,';
        const html = `
      <div style="font-family: Arial, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff;">
        <div style="text-align: center; border-bottom: 2px solid #064e3b; padding-bottom: 16px; margin-bottom: 22px;">
          <h2 style="color: #064e3b; margin: 0; font-size: 20px;">MV GREENTECH PVT LTD</h2>
          <p style="color: #64748b; font-size: 12px; margin: 4px 0 0 0;">Enterprise CRM &amp; ERP Security</p>
        </div>

        <h3 style="color: #0f172a; margin: 0 0 12px 0; font-size: 17px;">${heading}</h3>
        <p style="font-size: 14px; color: #334155; margin: 0 0 10px 0;">${greeting}</p>
        <p style="font-size: 14px; color: #475569; line-height: 1.6; margin: 0 0 22px 0;">${description}</p>

        <div style="background-color: #ecfdf5; border: 2px dashed #059669; border-radius: 12px; padding: 18px; text-align: center; margin: 0 0 22px 0;">
          <span style="display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #047857; font-weight: 700; margin-bottom: 6px;">Your 6-Digit Code</span>
          <span style="font-family: 'Courier New', monospace; font-size: 34px; font-weight: 800; letter-spacing: 8px; color: #064e3b;">${code}</span>
        </div>

        <div style="background-color: #f8fafc; border-radius: 10px; padding: 12px 14px; margin-bottom: 18px; font-size: 12px; color: #475569; line-height: 1.5;">
          <p style="margin: 0 0 4px 0;">• This code is valid for <strong>${this.EXPIRY_MINUTES} minutes</strong> only.</p>
          <p style="margin: 0;">• Never share this OTP with anyone. If you did not request this, you can safely ignore this email.</p>
        </div>

        <p style="font-size: 11px; color: #94a3b8; text-align: center; margin: 20px 0 0 0; border-top: 1px solid #f1f5f9; padding-top: 14px;">
          Sent securely from MV GREENTECH CRM (${new Date().toLocaleString('en-IN')})
        </p>
      </div>
    `;
        const text = `${heading}\n\nYour 6-digit MV GREENTECH CRM code is: ${code}\nValid for ${this.EXPIRY_MINUTES} minutes. Do not share this code with anyone.`;
        return { subject, html, text };
    }
    /**
     * Requests, stores, and dispatches a new OTP for an identifier (Email or Mobile)
     */
    static async sendOtp(identifier, purpose = 'LOGIN', channel = 'EMAIL', recipientName) {
        const normalizedIdentifier = identifier.toLowerCase().trim();
        if (channel === 'SMS') {
            const hasSmsConfig = Boolean(process.env.SMS_API_KEY || process.env.TWILIO_ACCOUNT_SID);
            if (!hasSmsConfig) {
                return {
                    success: false,
                    error: 'SMS OTP gateway is not configured yet. Please use Email to receive your OTP code.',
                    message: 'SMS gateway unavailable',
                };
            }
        }
        if (channel === 'EMAIL' && !normalizedIdentifier.includes('@')) {
            return {
                success: false,
                error: 'Please enter a valid registered email address.',
                message: 'Invalid email address',
            };
        }
        const rawCode = this.generateSecure6DigitCode();
        const otpHash = this.hashOtp(rawCode, normalizedIdentifier);
        const now = Date.now();
        const expiresAt = new Date(now + this.EXPIRY_MINUTES * 60 * 1000);
        let storedRecordId = null;
        let usedDatabase = false;
        try {
            // 1. Check existing active OTP for cooldown
            const existing = await prisma_1.prisma.otpVerification.findFirst({
                where: {
                    identifier: normalizedIdentifier,
                    purpose,
                    isVerified: false,
                },
                orderBy: { createdAt: 'desc' },
            });
            if (existing) {
                const secondsSinceLast = (now - existing.lastSentAt.getTime()) / 1000;
                if (secondsSinceLast < this.COOLDOWN_SECONDS) {
                    const remaining = Math.ceil(this.COOLDOWN_SECONDS - secondsSinceLast);
                    return {
                        success: false,
                        error: `Please wait ${remaining} seconds before requesting a new code.`,
                        cooldownSeconds: remaining,
                        message: `Rate limit: wait ${remaining}s`,
                    };
                }
            }
            // 2. Invalidate any old pending OTPs for this identifier/purpose
            await prisma_1.prisma.otpVerification.updateMany({
                where: {
                    identifier: normalizedIdentifier,
                    purpose,
                    isVerified: false,
                },
                data: { isVerified: true },
            });
            // 3. Store new hashed OTP record
            const created = await prisma_1.prisma.otpVerification.create({
                data: {
                    identifier: normalizedIdentifier,
                    purpose,
                    otpHash,
                    expiresAt,
                    attempts: 0,
                    maxAttempts: this.MAX_ATTEMPTS,
                    isVerified: false,
                    lastSentAt: new Date(now),
                },
            });
            storedRecordId = created.id;
            usedDatabase = true;
        }
        catch (dbErr) {
            console.warn('OTP DB unavailable, falling back to process memory store:', dbErr);
            const key = this.memoryKey(normalizedIdentifier, purpose);
            const memExisting = memoryOtpStore.get(key);
            if (memExisting && !memExisting.isVerified) {
                const secondsSinceLast = (now - memExisting.lastSentAt) / 1000;
                if (secondsSinceLast < this.COOLDOWN_SECONDS) {
                    const remaining = Math.ceil(this.COOLDOWN_SECONDS - secondsSinceLast);
                    return {
                        success: false,
                        error: `Please wait ${remaining} seconds before requesting a new code.`,
                        cooldownSeconds: remaining,
                        message: `Rate limit: wait ${remaining}s`,
                    };
                }
            }
            memoryOtpStore.set(key, {
                otpHash,
                expiresAt: expiresAt.getTime(),
                attempts: 0,
                maxAttempts: this.MAX_ATTEMPTS,
                isVerified: false,
                lastSentAt: now,
            });
        }
        // 4. Dispatch actual Email via configured relay/SMTP
        if (channel === 'EMAIL') {
            try {
                const { subject, html, text } = this.buildOtpEmailHtml(rawCode, purpose, recipientName);
                await (0, email_service_1.sendEmail)({
                    to: normalizedIdentifier,
                    subject,
                    html,
                    text,
                });
                console.log(`[EMAIL OTP DISPATCH] Sent ${purpose} OTP to ${normalizedIdentifier}`);
            }
            catch (emailErr) {
                console.error('[EMAIL OTP DISPATCH] Failed to send OTP email:', emailErr?.message || emailErr);
                // Clean up the unsent OTP so user isn't blocked by cooldown
                if (usedDatabase && storedRecordId) {
                    await prisma_1.prisma.otpVerification.delete({ where: { id: storedRecordId } }).catch(() => { });
                }
                else {
                    memoryOtpStore.delete(this.memoryKey(normalizedIdentifier, purpose));
                }
                return {
                    success: false,
                    error: 'Could not send OTP email right now. Please try again in a moment.',
                    message: 'Email delivery failed',
                };
            }
        }
        return {
            success: true,
            message: `A 6-digit verification code has been sent to ${normalizedIdentifier}.`,
            expiresInSeconds: this.EXPIRY_MINUTES * 60,
            cooldownSeconds: this.COOLDOWN_SECONDS,
        };
    }
    /**
     * Verifies an OTP code against stored hash
     */
    static async verifyOtp(identifier, code, purpose = 'LOGIN') {
        const normalizedIdentifier = identifier.toLowerCase().trim();
        const cleanCode = code.trim();
        if (!/^\d{6}$/.test(cleanCode)) {
            return { valid: false, error: 'OTP must be exactly 6 digits.' };
        }
        const expectedHash = this.hashOtp(cleanCode, normalizedIdentifier);
        try {
            const record = await prisma_1.prisma.otpVerification.findFirst({
                where: {
                    identifier: normalizedIdentifier,
                    purpose,
                    isVerified: false,
                },
                orderBy: { createdAt: 'desc' },
            });
            if (!record) {
                return { valid: false, error: 'No active OTP request found. Please request a new code.' };
            }
            if (new Date() > record.expiresAt) {
                return { valid: false, error: 'This verification code has expired. Please request a new one.' };
            }
            if (record.attempts >= record.maxAttempts) {
                return { valid: false, error: 'Too many invalid attempts. This OTP has been invalidated for security.' };
            }
            const isMatch = crypto_1.default.timingSafeEqual(Buffer.from(record.otpHash), Buffer.from(expectedHash));
            if (!isMatch) {
                await prisma_1.prisma.otpVerification.update({
                    where: { id: record.id },
                    data: { attempts: { increment: 1 } },
                });
                const remaining = record.maxAttempts - (record.attempts + 1);
                return {
                    valid: false,
                    error: `Invalid code. ${remaining > 0 ? `${remaining} attempts remaining.` : 'Code invalidated.'}`,
                };
            }
            await prisma_1.prisma.otpVerification.update({
                where: { id: record.id },
                data: { isVerified: true },
            });
            return { valid: true };
        }
        catch (err) {
            console.warn('DB check error during verifyOtp, checking in-memory store:', err);
            const key = this.memoryKey(normalizedIdentifier, purpose);
            const memRecord = memoryOtpStore.get(key);
            if (!memRecord || memRecord.isVerified) {
                return { valid: false, error: 'No active OTP request found. Please request a new code.' };
            }
            if (Date.now() > memRecord.expiresAt) {
                memoryOtpStore.delete(key);
                return { valid: false, error: 'This verification code has expired. Please request a new one.' };
            }
            if (memRecord.attempts >= memRecord.maxAttempts) {
                memoryOtpStore.delete(key);
                return { valid: false, error: 'Too many invalid attempts. This OTP has been invalidated for security.' };
            }
            const isMatch = crypto_1.default.timingSafeEqual(Buffer.from(memRecord.otpHash), Buffer.from(expectedHash));
            if (!isMatch) {
                memRecord.attempts += 1;
                const remaining = memRecord.maxAttempts - memRecord.attempts;
                return {
                    valid: false,
                    error: `Invalid code. ${remaining > 0 ? `${remaining} attempts remaining.` : 'Code invalidated.'}`,
                };
            }
            memRecord.isVerified = true;
            memoryOtpStore.delete(key);
            return { valid: true };
        }
    }
}
exports.OtpService = OtpService;
