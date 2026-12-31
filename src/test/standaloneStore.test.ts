import { beforeEach, describe, expect, it } from 'vitest';
import {
  getCustomerAuthSession,
  getCustomerOrderDetail,
  listCustomerAddresses,
  listCustomerOrders,
  mergeGuestEntriesIntoDbCart,
  previewCustomerCheckout,
  registerCustomerAccount,
  saveCustomerAddress,
  signInCustomerAccount,
  signOutCustomerAccount,
} from '@/services/customerAccountService';
import { getPublicPaymentConfig, placeCodOrder } from '@/services/paymentService';

describe('ANEXIA standalone account, cart, and COD checkout store', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('registers an account, signs back in, and places a Cash on Delivery order', async () => {
    const reg = await registerCustomerAccount({
      fullName: 'Ananya Rao',
      email: 'ananya@example.in',
      phone: '9876543210',
      password: 'Password123',
    });
    expect(reg.confirmationRequired).toBe(false);
    expect(reg.session?.email).toBe('ananya@example.in');

    await signOutCustomerAccount();
    expect(await getCustomerAuthSession()).toBeNull();

    const signedIn = await signInCustomerAccount('ananya@example.in', 'Password123');
    expect(signedIn.fullName).toBe('Ananya Rao');

    const cart = await mergeGuestEntriesIntoDbCart(signedIn.customerId, [
      { variantId: 'anx-var-serum-30', quantity: 2 },
    ]);
    expect(cart).toHaveLength(1);
    expect(cart[0].productName).toBe('Daily Barrier Serum');

    await saveCustomerAddress(signedIn.customerId, {
      label: 'Home',
      recipientName: 'Ananya Rao',
      phone: '9876543210',
      line1: '14 Indiranagar 100ft Rd',
      line2: '',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560038',
      isDefault: true,
    });

    const addresses = await listCustomerAddresses();
    expect(addresses).toHaveLength(1);

    const paymentCfg = await getPublicPaymentConfig();
    expect(paymentCfg.codEnabled).toBe(true);

    const preview = await previewCustomerCheckout({
      addressId: addresses[0].id,
      couponCode: 'WELCOME10',
    });
    expect(preview.couponValid).toBe(true);
    expect(preview.subtotal).toBe(1598);
    expect(preview.discount).toBe(160);
    expect(preview.shipping).toBe(0);
    expect(preview.total).toBe(1438);
    expect(preview.codAllowedForAddress).toBe(true);

    const codOrder = await placeCodOrder({
      addressId: addresses[0].id,
      couponCode: 'WELCOME10',
      idempotencyKey: 'idem-cod-1',
    });
    expect(codOrder.orderNumber).toMatch(/^ANX-/);
    expect(codOrder.totalAmount).toBe(1438);

    const orders = await listCustomerOrders();
    expect(orders).toHaveLength(1);
    expect(orders[0].paymentStatus).toBe('cod_pending');

    const detail = await getCustomerOrderDetail(codOrder.orderNumber);
    expect(detail?.paymentMethod).toBe('cod');
    expect(detail?.items[0].sku).toBe('ANX-SRM-30');
  });
});
