import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { verifyToken, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { userStore } from '../data/userStore';
import { sendEmail } from '../lib/email.service';

const escapeHtml = (str: string) =>
  str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function sendAccountAccessEmail(params: {
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  initialPassword?: string;
  isNewAccount?: boolean;
}): Promise<boolean> {
  try {
    const roleLabel = params.role.replace(/_/g, ' ');
    const fullName = escapeHtml(`${params.firstName} ${params.lastName}`.trim());
    const safeEmail = escapeHtml(params.email);
    const hasPassword = Boolean(params.initialPassword && params.initialPassword.trim().length >= 6);
    const safePass = hasPassword ? escapeHtml(params.initialPassword!.trim()) : '';
    const portalUrl = 'https://mvgreentechcrm.in/login';

    const heading = params.isNewAccount
      ? `Welcome to the Team, ${fullName}!`
      : `CRM & ERP Account Details, ${fullName}`;
    const introText = params.isNewAccount
      ? 'Your official CRM &amp; ERP account has been created by the Administrator. You can now sign in and access the portal according to your assigned department permissions.'
      : 'Your CRM &amp; ERP account email / profile details have been updated by the Administrator. Use the details below to sign in to the portal.';

    const passwordRowHtml = hasPassword
      ? `
            <tr>
              <td style="padding: 5px 0; color: #475569;">${params.isNewAccount ? 'Temporary Password:' : 'New Password:'}</td>
              <td style="padding: 5px 0; font-family: 'Courier New', monospace; font-weight: 800; color: #0f172a;">${safePass}</td>
            </tr>`
      : `
            <tr>
              <td style="padding: 5px 0; color: #475569;">Password:</td>
              <td style="padding: 5px 0; color: #334155;">Use your existing password (or click <strong>Forgot Password</strong> on login for Email OTP)</td>
            </tr>`;

    const html = `
      <div style="font-family: Arial, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff;">
        <div style="text-align: center; border-bottom: 2px solid #064e3b; padding-bottom: 16px; margin-bottom: 22px;">
          <h2 style="color: #064e3b; margin: 0; font-size: 20px;">MV GREENTECH PVT LTD</h2>
          <p style="color: #64748b; font-size: 12px; margin: 4px 0 0 0;">Enterprise CRM &amp; Supply Chain ERP Portal</p>
        </div>

        <h3 style="color: #0f172a; margin: 0 0 10px 0; font-size: 17px;">${heading}</h3>
        <p style="font-size: 14px; color: #475569; line-height: 1.6; margin: 0 0 20px 0;">
          ${introText}
        </p>

        <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 12px; padding: 18px; margin: 0 0 22px 0;">
          <p style="margin: 0 0 10px 0; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; color: #047857;">
            Your Account &amp; Login Details
          </p>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #1e293b;">
            <tr>
              <td style="padding: 5px 0; color: #475569; width: 140px;">Portal URL:</td>
              <td style="padding: 5px 0; font-weight: 600;"><a href="${portalUrl}" style="color: #064e3b;">${portalUrl}</a></td>
            </tr>
            <tr>
              <td style="padding: 5px 0; color: #475569;">Assigned Role:</td>
              <td style="padding: 5px 0; font-weight: 700; color: #064e3b;">${escapeHtml(roleLabel)}</td>
            </tr>
            <tr>
              <td style="padding: 5px 0; color: #475569;">Login Email:</td>
              <td style="padding: 5px 0; font-weight: 600;">${safeEmail}</td>
            </tr>${passwordRowHtml}
          </table>
        </div>

        <div style="text-align: center; margin: 0 0 22px 0;">
          <a href="${portalUrl}" style="display: inline-block; background-color: #059669; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 12px 26px; border-radius: 10px;">
            Sign In to CRM Portal
          </a>
        </div>

        <div style="background-color: #f8fafc; border-radius: 10px; padding: 12px 14px; font-size: 12px; color: #475569; line-height: 1.55;">
          <p style="margin: 0 0 4px 0; font-weight: 700; color: #0f172a;">Important Security Note:</p>
          <p style="margin: 0 0 4px 0;">• Please change your password after login from <strong>Settings &rarr; Security &amp; Password</strong> (or use <strong>Forgot Password</strong> anytime with Email OTP).</p>
          <p style="margin: 0;">• Do not share your login credentials with anyone.</p>
        </div>

        <p style="font-size: 11px; color: #94a3b8; text-align: center; margin: 22px 0 0 0; border-top: 1px solid #f1f5f9; padding-top: 14px;">
          Regards,<br/><strong>MV GREENTECH PVT LTD — IT &amp; Operations</strong>
        </p>
      </div>
    `;

    const passwordTextLine = hasPassword
      ? `Password: ${params.initialPassword!.trim()}\n`
      : `Password: Use your existing password (or use Forgot Password via Email OTP on login)\n`;
    const text = `MV GREENTECH PVT LTD - ${params.firstName} ${params.lastName}\n\nPortal URL: ${portalUrl}\nAssigned Role: ${roleLabel}\nLogin Email: ${params.email}\n${passwordTextLine}`;

    await sendEmail({
      to: params.email,
      subject: params.isNewAccount
        ? 'Welcome to MV GREENTECH CRM & ERP — Your Login Credentials'
        : 'MV GREENTECH CRM & ERP — Your Account & Login Details',
      html,
      text,
    });
    return true;
  } catch (err: any) {
    console.warn('[Account Email] Failed to dispatch account email:', err?.message || err);
    return false;
  }
}

const router = Router();

// Allow ADMINISTRATOR, DIRECTOR, and SALES_HEAD to access user routes
router.use(verifyToken, requireRole('ADMINISTRATOR', 'DIRECTOR', 'SALES_HEAD'));

const roleEnum = z.enum([
  'DIRECTOR',
  'SALES_HEAD',
  'SALESPERSON',
  'ADMINISTRATOR',
  'CUSTOMER_SUPPORT',
  'PURCHASE_STORES',
  'PRODUCTION',
  'QUALITY',
  'DISPATCH',
  'ACCOUNTANT',
]);

const createUserSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().min(1, 'Last name is required'),
  phone: z.string().optional().nullable(),
  role: roleEnum.default('SALESPERSON'),
  isActive: z.boolean().default(true),
});

const updateUserSchema = z.object({
  email: z.string().trim().email('Valid email address is required').optional(),
  password: z.string().min(6, 'Password must be at least 6 characters').optional().or(z.literal('')),
  firstName: z.string().trim().min(1).optional(),
  lastName: z.string().trim().min(1).optional(),
  phone: z.string().optional().nullable(),
  role: roleEnum.optional(),
  isActive: z.boolean().optional(),
});

const sendUserEmailSchema = z.object({
  newPassword: z.string().trim().min(6, 'Password must be at least 6 characters').optional().or(z.literal('')),
});

const userSelectFields = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  role: true,
  isActive: true,
  lastLogin: true,
  createdAt: true,
  updatedAt: true,
};

// GET / - List users with pagination and filters
router.get('/', async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.max(1, Math.min(500, parseInt(req.query.limit as string, 10) || 20));
  const skip = (page - 1) * limit;

  const search = (req.query.search as string | undefined)?.toLowerCase();
  const role = req.query.role as Role | undefined;
  const isActiveParam = req.query.isActive as string | undefined;

  try {
    const where: any = {};
    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (role && Object.values(Role).includes(role)) where.role = role;
    if (isActiveParam !== undefined) where.isActive = isActiveParam === 'true';

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        select: userSelectFields,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    res.json({
      success: true,
      data: users,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch {
    // In-memory fallback
    let filtered = userStore.getAll();
    if (search) {
      filtered = filtered.filter(
        (u) =>
          u.firstName.toLowerCase().includes(search) ||
          u.lastName.toLowerCase().includes(search) ||
          u.email.toLowerCase().includes(search) ||
          (u.phone && u.phone.includes(search))
      );
    }
    if (role) {
      filtered = filtered.filter((u) => u.role === role);
    }
    if (isActiveParam !== undefined) {
      const activeBool = isActiveParam === 'true';
      filtered = filtered.filter((u) => u.isActive === activeBool);
    }

    const total = filtered.length;
    const paginated = filtered.slice(skip, skip + limit);

    res.json({
      success: true,
      data: paginated,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  }
});

// GET /:id - Get specific user
router.get('/:id', async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
  const { id } = req.params;

  try {
    const user = await prisma.user.findUnique({
      where: { id },
      select: userSelectFields,
    });

    if (user) {
      res.json({ success: true, data: user });
      return;
    }
  } catch {
    // fallback check
  }

  const memUser = userStore.getById(id);
  if (memUser) {
    res.json({ success: true, data: memUser });
    return;
  }

  res.status(404).json({ success: false, error: 'User not found' });
});

// POST / - Create user (Admin only)
router.post(
  '/',
  requireRole('ADMINISTRATOR'),
  validate(createUserSchema),
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    const { email, password, firstName, lastName, phone, role, isActive } = req.body;
    const normEmail = email.toLowerCase().trim();

    try {
      const existing = await prisma.user.findUnique({
        where: { email: normEmail },
      });

      if (existing) {
        res.status(409).json({ success: false, error: 'A user with this email already exists' });
        return;
      }

      const hashedPassword = await bcrypt.hash(password, 10);

      const user = await prisma.user.create({
        data: {
          email: normEmail,
          password: hashedPassword,
          firstName,
          lastName,
          phone: phone || null,
          role,
          isActive: isActive !== undefined ? isActive : true,
        },
        select: userSelectFields,
      });

      // Mirror in store
      try {
        userStore.create({
          email: normEmail,
          passwordPlain: password,
          firstName,
          lastName,
          phone: phone || null,
          role,
          isActive: isActive !== undefined ? isActive : true,
        });
      } catch {
        // already exists in store
      }

      const emailSent = await sendAccountAccessEmail({
        email: normEmail,
        firstName,
        lastName,
        role,
        initialPassword: password,
        isNewAccount: true,
      });

      res.status(201).json({
        success: true,
        data: user,
        emailSent,
        message: emailSent
          ? `Account created and login credentials emailed to ${normEmail}.`
          : `Account created for ${normEmail} (welcome email delivery pending).`,
      });
    } catch {
      // In-memory fallback
      try {
        const newUser = userStore.create({
          email: normEmail,
          passwordPlain: password,
          firstName,
          lastName,
          phone: phone || null,
          role: role || 'SALESPERSON',
          isActive: isActive !== undefined ? isActive : true,
        });

        res.status(201).json({
          success: true,
          data: newUser,
        });
      } catch (err: any) {
        res.status(409).json({ success: false, error: err.message || 'User already exists' });
      }
    }
  }
);

// PUT /:id - Update user (Admin only)
router.put(
  '/:id',
  requireRole('ADMINISTRATOR'),
  validate(updateUserSchema),
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    const { id } = req.params;
    const { email, password, firstName, lastName, phone, role, isActive } = req.body;

    // Prevent administrators from changing their own role
    if (req.user?.id === id && role && role !== req.user.role) {
      res.status(400).json({ success: false, error: 'Administrators cannot alter their own system role' });
      return;
    }

    try {
      const user = await prisma.user.findUnique({ where: { id } });
      if (user) {
        const dataToUpdate: any = {};
        if (email !== undefined) {
          const normalizedEmail = email.toLowerCase().trim();
          if (normalizedEmail !== user.email) {
            const emailExists = await prisma.user.findUnique({ where: { email: normalizedEmail } });
            if (emailExists) {
              res.status(409).json({ success: false, error: 'Email is already in use by another user' });
              return;
            }
          }
          dataToUpdate.email = normalizedEmail;
        }

        if (password && password.trim().length >= 6) {
          dataToUpdate.password = await bcrypt.hash(password.trim(), 10);
        }
        if (firstName !== undefined) dataToUpdate.firstName = firstName;
        if (lastName !== undefined) dataToUpdate.lastName = lastName;
        if (phone !== undefined) dataToUpdate.phone = phone;
        if (role !== undefined) dataToUpdate.role = role;
        if (isActive !== undefined) dataToUpdate.isActive = isActive;

        const updatedUser = await prisma.user.update({
          where: { id },
          data: dataToUpdate,
          select: userSelectFields,
        });

        userStore.update(id, {
          email: dataToUpdate.email ?? email,
          firstName,
          lastName,
          phone,
          role,
          isActive,
          passwordPlain: password,
        });

        res.json({
          success: true,
          data: updatedUser,
          message: `Changes saved for ${updatedUser.firstName} ${updatedUser.lastName}.`,
        });
        return;
      }
    } catch {
      // fallback
    }

    const updated = userStore.update(id, {
      email: email ? email.toLowerCase().trim() : undefined,
      firstName,
      lastName,
      phone,
      role,
      isActive,
      passwordPlain: password,
    });

    if (updated) {
      res.json({
        success: true,
        data: updated,
        message: `Changes saved for ${updated.firstName} ${updated.lastName}.`,
      });
      return;
    }

    res.status(404).json({ success: false, error: 'User not found' });
  }
);

// POST /:id/send-email - Send account details (and optional new password) to any saved user email (Admin only)
router.post(
  '/:id/send-email',
  requireRole('ADMINISTRATOR'),
  validate(sendUserEmailSchema),
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    const { id } = req.params;
    const rawNewPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

    let targetUser: { id: string; email: string; firstName: string; lastName: string; role: string } | null = null;
    let inDatabase = false;

    try {
      const dbUser = await prisma.user.findUnique({ where: { id }, select: userSelectFields });
      if (dbUser) {
        targetUser = dbUser;
        inDatabase = true;
      }
    } catch {
      // fall through to userStore
    }

    if (!targetUser) {
      targetUser = userStore.getById(id) || null;
    }

    if (!targetUser) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    if (rawNewPassword.length >= 6) {
      if (inDatabase) {
        try {
          const hashedPassword = await bcrypt.hash(rawNewPassword, 10);
          await prisma.user.update({
            where: { id },
            data: { password: hashedPassword },
          });
        } catch (err: any) {
          res.status(500).json({ success: false, error: err?.message || 'Failed to update password before sending email.' });
          return;
        }
      }
      userStore.update(id, { passwordPlain: rawNewPassword });
    }

    const emailSent = await sendAccountAccessEmail({
      email: targetUser.email,
      firstName: targetUser.firstName,
      lastName: targetUser.lastName,
      role: targetUser.role,
      initialPassword: rawNewPassword.length >= 6 ? rawNewPassword : undefined,
      isNewAccount: false,
    });

    if (emailSent) {
      res.json({
        success: true,
        emailSent: true,
        message: `Account email successfully sent to ${targetUser.email}.`,
      });
      return;
    }

    res.status(502).json({
      success: false,
      emailSent: false,
      error: `Could not deliver email to ${targetUser.email}. Please verify the email address and try again.`,
    });
  }
);

// Toggle active/status handler
const handleToggleActive = async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
  const { id } = req.params;

  try {
    const user = await prisma.user.findUnique({ where: { id } });
    if (user) {
      if (user.id === req.user?.id) {
        res.status(400).json({ success: false, error: 'Cannot deactivate your own account' });
        return;
      }

      const updatedUser = await prisma.user.update({
        where: { id },
        data: { isActive: !user.isActive },
        select: userSelectFields,
      });

      userStore.toggleActive(id);

      res.json({
        success: true,
        data: updatedUser,
        message: `User ${updatedUser.isActive ? 'activated' : 'deactivated'} successfully`,
      });
      return;
    }
  } catch {
    // fallback check
  }

  const toggled = userStore.toggleActive(id);
  if (toggled) {
    res.json({
      success: true,
      data: toggled,
      message: `User ${toggled.isActive ? 'activated' : 'deactivated'} successfully`,
    });
    return;
  }

  res.status(404).json({ success: false, error: 'User not found' });
};

// Support BOTH routes (Admin only)
router.put('/:id/toggle-active', requireRole('ADMINISTRATOR'), handleToggleActive);
router.put('/:id/toggle-status', requireRole('ADMINISTRATOR'), handleToggleActive);

// DELETE /:id - Permanently delete user (Admin only)
router.delete('/:id', requireRole('ADMINISTRATOR'), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    if (req.user?.id === id) {
      res.status(400).json({ success: false, error: 'Cannot delete your own account' });
      return;
    }

    try {
      const user = await prisma.user.findUnique({ where: { id } });
      if (user) {
        // Find administrator to reassign non-nullable user foreign keys (e.g. Quotations, Leads created)
        const fallbackAdmin = await prisma.user.findFirst({
          where: { role: 'ADMINISTRATOR', id: { not: id } },
        });
        const reassignUserId = req.user?.id && req.user.id !== id ? req.user.id : fallbackAdmin?.id;

        const transactionOperations: any[] = [
          prisma.lead.updateMany({ where: { accountOwnerId: id }, data: { accountOwnerId: null } }),
          prisma.customer.updateMany({ where: { accountOwnerId: id }, data: { accountOwnerId: null } }),
          prisma.customerVisit.deleteMany({ where: { userId: id } }),
          prisma.followUp.deleteMany({ where: { userId: id } }),
          prisma.salesTarget.deleteMany({ where: { userId: id } }),
          prisma.notification.deleteMany({ where: { userId: id } }),
          prisma.leadActivity.deleteMany({ where: { userId: id } }),
          prisma.leadAssignment.deleteMany({ where: { userId: id } }),
          prisma.auditLog.updateMany({ where: { userId: id }, data: { userId: null } }),
        ];

        if (reassignUserId) {
          transactionOperations.push(
            prisma.lead.updateMany({ where: { createdById: id }, data: { createdById: reassignUserId } }),
            prisma.quotation.updateMany({ where: { userId: id }, data: { userId: reassignUserId } })
          );
        }

        transactionOperations.push(prisma.user.delete({ where: { id } }));

        await prisma.$transaction(transactionOperations);

        userStore.delete(id);

        res.json({
          success: true,
          message: `User ${user.firstName} ${user.lastName} has been permanently deleted.`,
        });
        return;
      }
    } catch (dbErr: any) {
      console.error('DB delete error:', dbErr);
      res.status(500).json({
        success: false,
        error: dbErr?.message || 'Failed to permanently delete user from database.',
      });
      return;
    }

    const memDeleted = userStore.delete(id);
    if (memDeleted) {
      res.json({ success: true, message: 'User permanently deleted.' });
      return;
    }

    res.status(404).json({ success: false, error: 'User not found' });
  } catch (error) {
    next(error);
  }
});

export default router;
