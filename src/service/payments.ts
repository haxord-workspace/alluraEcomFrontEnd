import api from './api';
import { firstNumber } from '../utils/number';

// -----------------------------------------------------------------------------
// Payment endpoints (customer, authenticated) — Razorpay standard checkout
// POST /payments/create  { orderId }                       -> Razorpay order to open the popup with
// POST /payments/verify  { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature }
// POST /payments/retry   { orderId }                       -> new Razorpay order after a failed/closed attempt
// POST /payments/failed  { orderId, razorpay_order_id, razorpay_payment_id? } -> records a failed
//                          attempt so the backend notifies the customer (WhatsApp/email/push)
// (POST /payments/webhooks/razorpay is called by Razorpay's servers, never by the browser.)
// -----------------------------------------------------------------------------

export interface RazorpayOrder {
  /** Razorpay order id, e.g. "order_Nx..." */
  razorpayOrderId: string;
  /** Amount in the smallest unit (paise) as Razorpay expects */
  amount?: number;
  currency: string;
  /** Public key id (rzp_test_… / rzp_live_…) if the backend sends it */
  keyId?: string;
  paymentId?: string;
}

export interface VerifyPaymentPayload {
  orderId: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface ReportPaymentFailurePayload {
  /** Our order's _id, the same one sent to /payments/create */
  orderId: string;
  razorpay_order_id: string;
  /** Razorpay omits this for some failure reasons (e.g. before an attempt is created) */
  razorpay_payment_id?: string;
}

/** Only 'FAILED' means the customer was notified; the others mean nothing changed */
export type PaymentFailureStatus = 'FAILED' | 'ALREADY_PAID' | 'PAYMENT_SUCCEEDED' | 'NO_ATTEMPT';

export interface ReportPaymentFailureResult {
  recorded: boolean;
  status: PaymentFailureStatus;
}

const unwrap = (response: any) => response?.data?.data ?? response?.data;

export const paymentErrorMessage = (error: any, fallback: string): string =>
  error?.response?.data?.error?.details?.[0]?.message || error?.response?.data?.message || fallback;

const mapRazorpayOrder = (data: any): RazorpayOrder => {
  const rz = data?.razorpayOrder || data?.razorpay || data?.gatewayOrder || data?.order || data || {};
  const razorpayOrderId =
    data?.razorpayOrderId || data?.razorpay_order_id || data?.gatewayOrderId || rz?.razorpayOrderId || rz?.id || '';
  return {
    razorpayOrderId,
    amount: firstNumber(rz?.amount, data?.amount, data?.amountInPaise),
    currency: rz?.currency || data?.currency || 'INR',
    keyId: data?.keyId || data?.key || data?.razorpayKeyId || data?.key_id || rz?.keyId,
    paymentId: data?.paymentId || data?.payment?._id || data?._id,
  };
};

/** POST /payments/create */
export const createPayment = async (orderId: string): Promise<RazorpayOrder> => {
  const response = await api.post('/payments/create', { orderId });
  const data = unwrap(response);
  if (import.meta.env.DEV) console.debug('[payments] create response', data);
  return mapRazorpayOrder(data);
};

/** POST /payments/retry */
export const retryPayment = async (orderId: string): Promise<RazorpayOrder> => {
  const response = await api.post('/payments/retry', { orderId });
  const data = unwrap(response);
  if (import.meta.env.DEV) console.debug('[payments] retry response', data);
  return mapRazorpayOrder(data);
};

/** POST /payments/verify — the backend checks the Razorpay signature */
export const verifyPayment = async (payload: VerifyPaymentPayload, headers?: Record<string, string>): Promise<void> => {
  await api.post('/payments/verify', payload, headers ? { headers } : undefined);
};

/**
 * POST /payments/failed — call only from Razorpay's `payment.failed` event, never from
 * `modal.ondismiss` (closing the popup isn't a failure). Safe to call more than once for the
 * same popup: the backend sends only one WhatsApp/email/push notification per order.
 * Errors must never be shown to the customer — callers should catch and `console.warn` only.
 */
export const reportPaymentFailed = async (payload: ReportPaymentFailurePayload): Promise<ReportPaymentFailureResult> => {
  const response = await api.post('/payments/failed', payload);
  const data = unwrap(response) || {};
  return {
    recorded: !!data.recorded,
    status: (data.status || 'NO_ATTEMPT') as PaymentFailureStatus,
  };
};
