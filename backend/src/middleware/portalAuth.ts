import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

/**
 * Customer-portal authentication.
 *
 * SECURITY: portal tokens are signed with a DIFFERENT secret than staff tokens,
 * so a customer token can never pass the staff `verifyToken` middleware (which
 * guards every internal CRM/ERP route), and vice versa.
 */
export const PORTAL_JWT_SECRET =
  process.env.PORTAL_JWT_SECRET ||
  `${process.env.JWT_SECRET || 'mv-greentech-crm-secret-2024'}::customer-portal`;

export interface PortalCustomer {
  accountId: string;
  customerId: string;
  loginId: string;
  type: 'CUSTOMER';
}

declare global {
  namespace Express {
    interface Request {
      portal?: PortalCustomer;
    }
  }
}

export const signPortalToken = (payload: Omit<PortalCustomer, 'type'>): string =>
  jwt.sign({ ...payload, type: 'CUSTOMER' }, PORTAL_JWT_SECRET, { expiresIn: '7d' });

export const verifyPortalToken = (req: Request, res: Response, next: NextFunction): void => {
  try {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : header?.trim();
    if (!token) {
      res.status(401).json({ success: false, error: 'Please log in to continue' });
      return;
    }
    const decoded = jwt.verify(token, PORTAL_JWT_SECRET) as PortalCustomer;
    if (decoded.type !== 'CUSTOMER' || !decoded.customerId || !decoded.accountId) {
      res.status(401).json({ success: false, error: 'Invalid session' });
      return;
    }
    req.portal = decoded;
    next();
  } catch (err) {
    const expired = err instanceof jwt.TokenExpiredError;
    res.status(401).json({ success: false, error: expired ? 'Session expired. Please log in again.' : 'Invalid session' });
  }
};
