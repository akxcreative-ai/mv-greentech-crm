"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyPortalToken = exports.signPortalToken = exports.PORTAL_JWT_SECRET = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
/**
 * Customer-portal authentication.
 *
 * SECURITY: portal tokens are signed with a DIFFERENT secret than staff tokens,
 * so a customer token can never pass the staff `verifyToken` middleware (which
 * guards every internal CRM/ERP route), and vice versa.
 */
exports.PORTAL_JWT_SECRET = process.env.PORTAL_JWT_SECRET ||
    `${process.env.JWT_SECRET || 'mv-greentech-crm-secret-2024'}::customer-portal`;
const signPortalToken = (payload) => jsonwebtoken_1.default.sign({ ...payload, type: 'CUSTOMER' }, exports.PORTAL_JWT_SECRET, { expiresIn: '7d' });
exports.signPortalToken = signPortalToken;
const verifyPortalToken = (req, res, next) => {
    try {
        const header = req.headers.authorization;
        const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : header?.trim();
        if (!token) {
            res.status(401).json({ success: false, error: 'Please log in to continue' });
            return;
        }
        const decoded = jsonwebtoken_1.default.verify(token, exports.PORTAL_JWT_SECRET);
        if (decoded.type !== 'CUSTOMER' || !decoded.customerId || !decoded.accountId) {
            res.status(401).json({ success: false, error: 'Invalid session' });
            return;
        }
        req.portal = decoded;
        next();
    }
    catch (err) {
        const expired = err instanceof jsonwebtoken_1.default.TokenExpiredError;
        res.status(401).json({ success: false, error: expired ? 'Session expired. Please log in again.' : 'Invalid session' });
    }
};
exports.verifyPortalToken = verifyPortalToken;
