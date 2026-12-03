import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { UserCog, Plus, Pencil, UserCheck, UserX, AlertCircle, Trash2, Mail, Send, CheckCircle2 } from 'lucide-react';
import { usersApi } from '../lib/api';
import type { User, Column } from '../lib/types';
import { DataTable } from '../components/ui/DataTable';
import { GlassCard } from '../components/ui/GlassCard';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { SearchBar } from '../components/ui/SearchBar';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';

const userSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().min(1, 'Last name is required'),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().optional(),
  role: z.enum([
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
  ]),
  password: z.string().min(6, 'Password must be at least 6 characters').optional().or(z.literal('')),
});

type UserFormData = z.infer<typeof userSchema>;

export const UserManagementPage: React.FC = () => {
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [mailPromptUser, setMailPromptUser] = useState<User | null>(null);
  const [mailJustSaved, setMailJustSaved] = useState(false);
  const [mailNewPassword, setMailNewPassword] = useState('');
  const [mailError, setMailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const { data: usersResponse, isLoading } = useQuery({
    queryKey: ['users', { page, limit, search }],
    queryFn: () => usersApi.list({ page, limit, search: search || undefined }),
    placeholderData: (previousData) => previousData,
    refetchInterval: 5000, // Live poll every 5s so new logins update immediately
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<UserFormData>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      role: 'SALESPERSON',
    },
  });

  const openCreateModal = () => {
    setEditingUser(null);
    setFormError(null);
    reset({
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      role: 'SALESPERSON',
      password: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (user: User) => {
    setEditingUser(user);
    setFormError(null);
    reset({
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone || '',
      role: user.role,
      password: '',
    });
    setIsModalOpen(true);
  };

  const openSendMailModal = (user: User, justSaved = false, initialError: string | null = null) => {
    setMailPromptUser(user);
    setMailJustSaved(justSaved);
    setMailNewPassword('');
    setMailError(initialError);
  };

  const saveMutation = useMutation({
    mutationFn: async (data: UserFormData) => {
      const isEdit = Boolean(editingUser);
      const res = editingUser
        ? await usersApi.update(editingUser.id, data)
        : await usersApi.create(data);
      return { res, isEdit };
    },
    onSuccess: ({ res, isEdit }: { res: any; isEdit: boolean }) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setIsModalOpen(false);
      setFormError(null);

      if (isEdit && res?.data) {
        if (res?.message) {
          setStatusNotice(res.message);
          setTimeout(() => setStatusNotice(null), 7000);
        }
        openSendMailModal(res.data, true, null);
        return;
      }

      if (!isEdit && res?.emailSent === false && res?.data) {
        openSendMailModal(
          res.data,
          true,
          'Account created, but automatic email failed to send. You can retry sending below.'
        );
        return;
      }

      if (res?.message) {
        setStatusNotice(res.message);
        setTimeout(() => setStatusNotice(null), 7000);
      }
    },
    onError: (err: any) => {
      const msg = err.response?.data?.error || err.message || 'Failed to save user. Please verify all fields.';
      setFormError(msg);
    },
  });

  const sendEmailMutation = useMutation({
    mutationFn: async () => {
      if (!mailPromptUser) throw new Error('No user selected');
      const trimmedPass = mailNewPassword.trim();
      if (trimmedPass.length > 0 && trimmedPass.length < 6) {
        throw new Error('New password must be at least 6 characters (or leave blank).');
      }
      return usersApi.sendAccountEmail(
        mailPromptUser.id,
        trimmedPass ? { newPassword: trimmedPass } : undefined
      );
    },
    onSuccess: (res: any) => {
      const sentEmail = mailPromptUser?.email;
      setMailPromptUser(null);
      setMailNewPassword('');
      setMailError(null);
      setStatusNotice(res?.message || `Account email successfully sent to ${sentEmail}.`);
      setTimeout(() => setStatusNotice(null), 8000);
    },
    onError: (err: any) => {
      const msg = err.response?.data?.error || err.message || 'Failed to send email.';
      setMailError(msg);
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: (id: string) => usersApi.toggleStatus(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: any) => {
      alert(err.response?.data?.error || err.message || 'Failed to toggle user status');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => usersApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setUserToDelete(null);
    },
    onError: (err: any) => {
      alert(err.response?.data?.error || err.message || 'Failed to delete user');
    },
  });

  const columns: Column<User>[] = [
    {
      header: 'Name',
      accessorKey: 'firstName',
      render: (u) => (
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 flex items-center justify-center font-bold text-xs">
            {u.firstName.charAt(0).toUpperCase()}
          </div>
          <div>
            <p className="text-sm font-semibold text-white">
              {u.firstName} {u.lastName}
            </p>
            <p className="text-[11px] text-white/40">{u.email}</p>
          </div>
        </div>
      ),
    },
    {
      header: 'Role',
      accessorKey: 'role',
      render: (u) => <Badge status={u.role} size="sm" />,
    },
    {
      header: 'Phone',
      accessorKey: 'phone',
      render: (u) => <span className="text-xs text-white/70">{u.phone || '—'}</span>,
    },
    {
      header: 'Status',
      accessorKey: 'isActive',
      render: (u) => (
        <Badge status={u.isActive ? 'ACTIVE' : 'DISCONTINUED'} size="sm" dot />
      ),
    },
    {
      header: 'Last Login',
      accessorKey: 'lastLogin',
      render: (u) => {
        if (!u.lastLogin) {
          return (
            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-500">
              Never
            </span>
          );
        }
        const d = new Date(u.lastLogin);
        const diffMs = Date.now() - d.getTime();
        const isRecent = diffMs < 5 * 60 * 1000; // Logged in within 5 minutes

        return (
          <div className="text-xs leading-tight">
            <div className="flex items-center gap-1.5">
              {isRecent && (
                <span className="relative flex h-2 w-2" title="Active now / Logged in recently">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
              )}
              <span className="text-slate-900 font-semibold block">
                {d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
              </span>
            </div>
            <span className="text-emerald-700 font-mono text-[11px] block mt-0.5 font-bold">
              {d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}
            </span>
          </div>
        );
      },
    },
    {
      header: 'Actions',
      className: 'text-right',
      render: (u) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => openEditModal(u)}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white/60 hover:text-blue-400 transition-colors"
            title="Edit User"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            onClick={() => openSendMailModal(u, false, null)}
            className="p-1.5 rounded-lg hover:bg-emerald-500/20 text-white/60 hover:text-emerald-400 transition-colors"
            title="Send Account Email"
          >
            <Mail className="w-4 h-4" />
          </button>
          <button
            onClick={() => toggleStatusMutation.mutate(u.id)}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white/60 hover:text-white transition-colors"
            title={u.isActive ? 'Deactivate User' : 'Activate User'}
          >
            {u.isActive ? (
              <UserX className="w-4 h-4 text-amber-400" />
            ) : (
              <UserCheck className="w-4 h-4 text-emerald-400" />
            )}
          </button>
          <button
            onClick={() => setUserToDelete(u)}
            className="p-1.5 rounded-lg hover:bg-rose-500/20 text-white/50 hover:text-rose-400 transition-colors"
            title="Permanently Delete User"
          >
            <Trash2 className="w-4 h-4 text-rose-400" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <UserCog className="w-6 h-6 text-purple-400" />
            User Management & Access Control
          </h1>
          <p className="text-xs text-white/50 mt-1">
            Manage sales directors, representatives, quotas, and permission roles
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          leftIcon={<Plus className="w-4 h-4" />}
          onClick={openCreateModal}
        >
          Add New User
        </Button>
      </div>

      {statusNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-900 font-medium flex justify-between items-center">
          <span>✔ {statusNotice}</span>
          <button onClick={() => setStatusNotice(null)} className="text-emerald-700 underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Search Bar */}
      <GlassCard padding={false} className="p-4">
        <SearchBar
          placeholder="Search by user name or email..."
          value={search}
          onSearch={(val) => {
            if (val !== search) {
              setSearch(val);
              setPage(1);
            }
          }}
        />
      </GlassCard>

      {/* Table */}
      <GlassCard padding={false} className="p-2 sm:p-4">
        <DataTable
          columns={columns}
          data={usersResponse?.data || []}
          isLoading={isLoading}
          pagination={usersResponse?.pagination}
          onPageChange={setPage}
          onLimitChange={(newLimit) => {
            setLimit(newLimit);
            setPage(1);
          }}
          pageSizeOptions={[10, 20, 25, 50, 100, 200, 500]}
          exportTitle="User Management"
          emptyMessage="No users found."
        />
      </GlassCard>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingUser ? `Edit User: ${editingUser.firstName} ${editingUser.lastName}` : 'Add CRM User'}
        subtitle="Configure profile and assign role"
      >
        <form onSubmit={handleSubmit((data) => saveMutation.mutate(data))} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <Input
              label="First Name"
              required
              error={errors.firstName?.message}
              {...register('firstName')}
            />
            <Input
              label="Last Name"
              required
              error={errors.lastName?.message}
              {...register('lastName')}
            />
          </div>

          <Input
            label="Email Address"
            type="email"
            placeholder="name@gmail.com, name@company.com, etc."
            helperText="All email providers supported (Gmail, Outlook, Rediffmail, Company domains)"
            required
            error={errors.email?.message}
            {...register('email')}
          />

          <Input
            label="Mobile Phone"
            type="tel"
            error={errors.phone?.message}
            {...register('phone')}
          />

          <Select label="Role / Permission Level" {...register('role')}>
            <option value="SALESPERSON">Salesperson (CRM Field & Leads)</option>
            <option value="CUSTOMER_SUPPORT">Customer Support (Quotation Prep)</option>
            <option value="SALES_HEAD">Sales Head (CRM Team Supervisor)</option>
            <option value="PURCHASE_STORES">Purchase & Stores (Inventory, PR, PO, GRN)</option>
            <option value="PRODUCTION">Production (BOM & Factory Orders)</option>
            <option value="QUALITY">Quality Control (QC Inspection)</option>
            <option value="DISPATCH">Dispatch & Logistics (Packing & Delivery)</option>
            <option value="ACCOUNTANT">Accountant (Payments, Vendor Bills & Receipts)</option>
            <option value="DIRECTOR">Director (All Approvals & Overview)</option>
            <option value="ADMINISTRATOR">Administrator (Full System Control)</option>
          </Select>

          {!editingUser && (
            <Input
              label="Initial Password"
              type="password"
              placeholder="Minimum 6 characters"
              required
              error={errors.password?.message}
              {...register('password')}
            />
          )}

          <div className="flex justify-end gap-3 pt-3 border-t border-white/10">
            <Button type="button" variant="secondary" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting || saveMutation.isPending}
            >
              {editingUser ? 'Save Changes' : 'Create User'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Permanent Delete Confirmation Modal */}
      {userToDelete && (
        <Modal
          isOpen={!!userToDelete}
          onClose={() => setUserToDelete(null)}
          title="Permanently Delete User"
        >
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 text-rose-400 mt-0.5" />
              <div>
                <p className="font-semibold text-sm text-rose-200">Warning: Irreversible Action</p>
                <p className="mt-1 text-white/80">
                  Are you sure you want to permanently delete account for <strong className="text-white">{userToDelete.firstName} {userToDelete.lastName}</strong> ({userToDelete.email})?
                </p>
                <p className="mt-1 text-white/50 text-[11px]">
                  All assigned records will be unlinked and this user account will be permanently erased from the database.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setUserToDelete(null)}
                disabled={deleteMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={() => deleteMutation.mutate(userToDelete.id)}
                isLoading={deleteMutation.isPending}
              >
                Permanently Delete
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Send Account Email Option Modal (Opens after Save Changes or via Mail Action) */}
      {mailPromptUser && (
        <Modal
          isOpen={!!mailPromptUser}
          onClose={() => setMailPromptUser(null)}
          title="Send Account Details Email"
          subtitle="Deliver login instructions to the saved email address"
        >
          <div className="space-y-4">
            {mailJustSaved && !mailError && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>
                  Changes saved for <strong>{mailPromptUser.firstName} {mailPromptUser.lastName}</strong>. Ready to send mail!
                </span>
              </div>
            )}

            {mailError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>{mailError}</span>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Recipient Email:</span>
                <span className="font-semibold text-slate-900 break-all">{mailPromptUser.email}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">User &amp; Role:</span>
                <span className="font-medium text-slate-800">
                  {mailPromptUser.firstName} {mailPromptUser.lastName} ({mailPromptUser.role.replace(/_/g, ' ')})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Portal URL:</span>
                <span className="font-medium text-emerald-700">https://mvgreentechcrm.in/login</span>
              </div>
            </div>

            <Input
              label="New / Temporary Password (Optional)"
              type="text"
              placeholder="Leave blank to keep existing password, or enter new password (min 6 chars)"
              helperText="If entered, user's password will be updated and included inside this email."
              value={mailNewPassword}
              onChange={(e) => {
                setMailNewPassword(e.target.value);
                if (mailError) setMailError(null);
              }}
            />

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setMailPromptUser(null)}
                disabled={sendEmailMutation.isPending}
              >
                Skip / Close
              </Button>
              <Button
                type="button"
                variant="primary"
                leftIcon={<Send className="w-4 h-4" />}
                onClick={() => sendEmailMutation.mutate()}
                isLoading={sendEmailMutation.isPending}
              >
                Send Mail Now
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
