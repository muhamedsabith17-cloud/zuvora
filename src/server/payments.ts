import crypto from 'crypto';

const SANDBOX_SECRET =
  process.env.RAZORPAY_KEY_SECRET ||
  process.env.AUTH_SESSION_SECRET ||
  crypto.randomBytes(32).toString('hex');

export function getPaymentGatewayStatus() {
  const keyId = process.env.RAZORPAY_KEY_ID || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
  const configured = Boolean(keyId && keySecret);
  return {
    provider: 'Razorpay (UPI / Cards / Net Banking)',
    configured,
    mode: configured ? ('live_or_merchant_test' as const) : ('test_sandbox' as const),
    keyId: configured ? keyId : null,
  };
}

export async function createRazorpayOrTestOrder(params: {
  amountInr: number;
  receiptId: string;
  planCode: string;
  userId: string;
}) {
  const keyId = process.env.RAZORPAY_KEY_ID || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET || '';

  if (keyId && keySecret) {
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const resp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: params.amountInr * 100, // paise
        currency: 'INR',
        receipt: params.receiptId,
        notes: {
          planCode: params.planCode,
          userId: params.userId,
        },
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Razorpay order creation failed: ${errText}`);
    }

    const order = (await resp.json()) as { id: string; amount: number; currency: string };
    return {
      orderId: order.id,
      amountPaise: order.amount,
      currency: order.currency,
      mode: 'live' as const,
      keyId,
    };
  }

  // Server-signed Test Sandbox order (requires server HMAC verification, never frontend-only)
  const orderId = `order_test_${crypto.randomBytes(8).toString('hex')}`;
  return {
    orderId,
    amountPaise: params.amountInr * 100,
    currency: 'INR',
    mode: 'test' as const,
    keyId: null,
  };
}

export function generateTestSandboxSignature(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', SANDBOX_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

export function verifyGatewaySignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  mode: 'live' | 'test';
}): boolean {
  const secret =
    params.mode === 'live' && process.env.RAZORPAY_KEY_SECRET
      ? process.env.RAZORPAY_KEY_SECRET
      : SANDBOX_SECRET;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex');

  const a = Buffer.from(params.signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
