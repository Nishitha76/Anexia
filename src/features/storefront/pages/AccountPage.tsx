import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { EditorialSectionHeader } from '@/components/LuxuryDivider';
import { formatMoney } from '@/lib/adminRules';
import { customerAddressSchema, customerProfileSchema } from '@/lib/storefrontValidators';
import {
  deleteCustomerAddress,
  listCustomerAddresses,
  listCustomerOrders,
  saveCustomerAddress,
  updateCustomerProfileDetails,
} from '@/services/customerAccountService';
import type { CustomerAddress } from '@/types/storefront';
import { useCustomer } from '../context/customerContextValue';

type ProfileValues = z.output<typeof customerProfileSchema>;
type AddressValues = z.output<typeof customerAddressSchema>;

export function AccountPage() {
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const { customer, isLoading, refreshProfile, logoutCustomer } = useCustomer();

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingAddress, setEditingAddress] = useState<CustomerAddress | null>(null);

  const activeTab: 'overview' | 'profile' | 'addresses' | 'orders' =
    pathname === '/account/profile'
      ? 'profile'
      : pathname === '/account/addresses'
        ? 'addresses'
        : pathname === '/account/orders'
          ? 'orders'
          : 'overview';

  const addressesQuery = useQuery({
    queryKey: ['storefront', 'addresses', customer?.customerId],
    queryFn: listCustomerAddresses,
    enabled: Boolean(customer),
  });

  const ordersQuery = useQuery({
    queryKey: ['storefront', 'orders', customer?.customerId],
    queryFn: listCustomerOrders,
    enabled: Boolean(customer),
  });

  const profileForm = useForm({
    resolver: zodResolver(customerProfileSchema),
    values: {
      fullName: customer?.fullName ?? '',
      phone: customer?.phone ?? '',
    },
  });

  const addressForm = useForm({
    resolver: zodResolver(customerAddressSchema),
    defaultValues: {
      label: 'Home',
      recipientName: customer?.fullName ?? '',
      phone: customer?.phone ?? '',
      line1: '',
      line2: '',
      city: '',
      state: '',
      postalCode: '',
      isDefault: true,
    },
  });

  const profileMutation = useMutation({
    mutationFn: (v: ProfileValues) =>
      updateCustomerProfileDetails({ fullName: v.fullName, phone: v.phone ?? '' }),
    onSuccess: async () => {
      setErrorMsg(null);
      setStatusMsg('Profile updated.');
      await refreshProfile();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Update failed'),
  });

  const addressMutation = useMutation({
    mutationFn: (v: AddressValues) => {
      if (!customer) throw new Error('Sign in required');
      return saveCustomerAddress(
        customer.customerId,
        {
          label: v.label,
          recipientName: v.recipientName,
          phone: v.phone,
          line1: v.line1,
          line2: v.line2 ?? '',
          city: v.city,
          state: v.state,
          postalCode: v.postalCode,
          isDefault: v.isDefault,
        },
        editingAddress?.id,
      );
    },
    onSuccess: () => {
      setErrorMsg(null);
      setStatusMsg(editingAddress ? 'Address updated.' : 'Address added.');
      setEditingAddress(null);
      addressForm.reset({
        label: 'Home',
        recipientName: customer?.fullName ?? '',
        phone: customer?.phone ?? '',
        line1: '',
        line2: '',
        city: '',
        state: '',
        postalCode: '',
        isDefault: false,
      });
      queryClient.invalidateQueries({ queryKey: ['storefront', 'addresses'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Unable to save address'),
  });

  const deleteAddressMutation = useMutation({
    mutationFn: (id: string) => deleteCustomerAddress(id),
    onSuccess: () => {
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ['storefront', 'addresses'] });
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Delete failed'),
  });

  if (isLoading) {
    return (
      <section className="mx-auto max-w-container px-4 py-16 text-sm text-ink-secondary sm:px-6 lg:px-10">
        Loading your account...
      </section>
    );
  }

  if (!customer) {
    return <Navigate to={`/login?redirect=${encodeURIComponent(pathname)}`} replace />;
  }

  const startEditAddress = (addr: CustomerAddress) => {
    setEditingAddress(addr);
    addressForm.reset({
      label: addr.label,
      recipientName: addr.recipientName,
      phone: addr.phone,
      line1: addr.line1,
      line2: addr.line2,
      city: addr.city,
      state: addr.state,
      postalCode: addr.postalCode,
      isDefault: addr.isDefault,
    });
  };

  return (
    <section className="mx-auto max-w-container space-y-8 px-4 py-12 sm:px-6 lg:px-10">
      <EditorialSectionHeader
        eyebrow="Customer Account"
        title={`Welcome, ${customer.fullName || customer.email}`}
        subtitle={customer.email}
        align="left"
        headingLevel="h1"
        action={
          <Button
            variant="secondary"
            className="text-xs uppercase tracking-[0.12em]"
            onClick={logoutCustomer}
          >
            Sign Out
          </Button>
        }
      />

      <nav aria-label="Account sections" className="flex flex-wrap gap-2">
        {[
          { to: '/account', label: 'Overview', key: 'overview' },
          { to: '/account/profile', label: 'Profile', key: 'profile' },
          { to: '/account/addresses', label: 'Addresses', key: 'addresses' },
          { to: '/account/orders', label: 'Orders', key: 'orders' },
        ].map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            className={`rounded-btn border px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] transition-colors ${
              activeTab === tab.key
                ? 'border-brand-burgundy bg-brand-burgundy text-ink-on-dark shadow-soft'
                : 'border-line-subtle bg-surface-pearl text-ink-primary hover:border-brand-champagne hover:bg-surface-sand/60'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {statusMsg && (
        <div
          role="status"
          className="rounded-btn border border-status-success/40 bg-[#EDF6F1] p-3 text-xs text-status-success"
        >
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {errorMsg}
        </div>
      )}

      {(activeTab === 'overview' || activeTab === 'profile') && (
        <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft">
          <h2 className="font-display text-2xl text-ink-primary">Personal Details</h2>
          <form
            onSubmit={profileForm.handleSubmit((v) => profileMutation.mutate(v))}
            className="mt-4 grid gap-4 md:grid-cols-3"
            noValidate
          >
            <div>
              <label htmlFor="prof-name" className="block text-xs font-semibold">
                Full Name *
              </label>
              <input
                id="prof-name"
                {...profileForm.register('fullName')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
              {profileForm.formState.errors.fullName && (
                <p className="mt-1 text-xs text-status-error">
                  {profileForm.formState.errors.fullName.message}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="prof-phone" className="block text-xs font-semibold">
                Mobile Number (10 digits)
              </label>
              <input
                id="prof-phone"
                {...profileForm.register('phone')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
              {profileForm.formState.errors.phone && (
                <p className="mt-1 text-xs text-status-error">
                  {profileForm.formState.errors.phone.message}
                </p>
              )}
            </div>
            <div className="flex items-end">
              <Button type="submit" isLoading={profileMutation.isPending}>
                Save Profile
              </Button>
            </div>
          </form>
        </div>
      )}

      {(activeTab === 'overview' || activeTab === 'addresses') && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <h2 className="font-display text-2xl text-ink-primary">Saved Delivery Addresses</h2>
            {(addressesQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-ink-secondary">No saved addresses yet.</p>
            ) : (
              (addressesQuery.data ?? []).map((addr) => (
                <div
                  key={addr.id}
                  className="rounded-card border border-line-subtle bg-surface-pearl p-4 text-xs shadow-soft"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-sm">
                      {addr.label} {addr.isDefault ? '· Default' : ''}
                    </p>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => startEditAddress(addr)}
                        className="font-semibold text-brand-burgundy hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteAddressMutation.mutate(addr.id)}
                        className="text-status-error hover:underline"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 font-medium text-ink-primary">
                    {addr.recipientName} · {addr.phone}
                  </p>
                  <p className="text-ink-secondary">
                    {addr.line1}
                    {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} —{' '}
                    {addr.postalCode} ({addr.countryCode})
                  </p>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={addressForm.handleSubmit((v) => addressMutation.mutate(v))}
            className="space-y-3 rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft lg:col-span-6"
            noValidate
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl text-ink-primary">
                {editingAddress ? 'Edit Address' : 'Add Delivery Address'}
              </h3>
              {editingAddress && (
                <button
                  type="button"
                  onClick={() => setEditingAddress(null)}
                  className="text-xs text-ink-secondary hover:underline"
                >
                  Cancel
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="addr-label" className="block text-xs font-semibold">
                  Label *
                </label>
                <input
                  id="addr-label"
                  {...addressForm.register('label')}
                  className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
                {addressForm.formState.errors.label && (
                  <p className="mt-1 text-xs text-status-error">
                    {addressForm.formState.errors.label.message}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="addr-recip" className="block text-xs font-semibold">
                  Recipient Name *
                </label>
                <input
                  id="addr-recip"
                  {...addressForm.register('recipientName')}
                  className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
                {addressForm.formState.errors.recipientName && (
                  <p className="mt-1 text-xs text-status-error">
                    {addressForm.formState.errors.recipientName.message}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="addr-phone" className="block text-xs font-semibold">
                  Mobile Number *
                </label>
                <input
                  id="addr-phone"
                  {...addressForm.register('phone')}
                  className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
                {addressForm.formState.errors.phone && (
                  <p className="mt-1 text-xs text-status-error">
                    {addressForm.formState.errors.phone.message}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="addr-pin" className="block text-xs font-semibold">
                  Indian PIN Code *
                </label>
                <input
                  id="addr-pin"
                  {...addressForm.register('postalCode')}
                  className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
                {addressForm.formState.errors.postalCode && (
                  <p className="mt-1 text-xs text-status-error">
                    {addressForm.formState.errors.postalCode.message}
                  </p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="addr-l1" className="block text-xs font-semibold">
                  Address Line 1 *
                </label>
                <input
                  id="addr-l1"
                  {...addressForm.register('line1')}
                  className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
                {addressForm.formState.errors.line1 && (
                  <p className="mt-1 text-xs text-status-error">
                    {addressForm.formState.errors.line1.message}
                  </p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="addr-l2" className="block text-xs font-semibold">
                  Address Line 2 (optional)
                </label>
                <input
                  id="addr-l2"
                  {...addressForm.register('line2')}
                  className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="addr-city" className="block text-xs font-semibold">
                  City *
                </label>
                <input
                  id="addr-city"
                  {...addressForm.register('city')}
                  className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
                {addressForm.formState.errors.city && (
                  <p className="mt-1 text-xs text-status-error">
                    {addressForm.formState.errors.city.message}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="addr-state" className="block text-xs font-semibold">
                  State *
                </label>
                <input
                  id="addr-state"
                  {...addressForm.register('state')}
                  className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
                />
                {addressForm.formState.errors.state && (
                  <p className="mt-1 text-xs text-status-error">
                    {addressForm.formState.errors.state.message}
                  </p>
                )}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" {...addressForm.register('isDefault')} className="h-4 w-4" />
              Set as default delivery address
            </label>

            <Button type="submit" isLoading={addressMutation.isPending}>
              {editingAddress ? 'Update Address' : 'Save Address'}
            </Button>
          </form>
        </div>
      )}

      {(activeTab === 'overview' || activeTab === 'orders') && (
        <div className="rounded-card border border-line-subtle bg-surface-pearl p-6 shadow-soft">
          <h2 className="font-display text-2xl text-ink-primary">Order History</h2>
          {ordersQuery.isLoading ? (
            <p className="mt-3 text-sm text-ink-secondary">Loading orders...</p>
          ) : (ordersQuery.data ?? []).length === 0 ? (
            <p className="mt-3 text-sm text-ink-secondary">
              You have not placed any orders with this account yet.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-line-subtle text-sm">
              {(ordersQuery.data ?? []).map((o) => (
                <div
                  key={o.orderNumber}
                  className="flex flex-wrap items-center justify-between gap-4 py-3"
                >
                  <div>
                    <Link
                      to={`/account/orders/${o.orderNumber}`}
                      className="font-semibold text-brand-burgundy hover:underline"
                    >
                      {o.orderNumber}
                    </Link>
                    <p className="text-xs text-ink-secondary">
                      {new Date(o.createdAt).toLocaleString('en-IN')} · Status:{' '}
                      <strong>{o.orderStatus}</strong> · Payment: <strong>{o.paymentStatus}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-semibold">{formatMoney(o.totalAmount, o.currency)}</span>
                    <Link
                      to={`/account/orders/${o.orderNumber}`}
                      className="text-xs font-semibold text-brand-burgundy hover:underline"
                    >
                      View Details
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
