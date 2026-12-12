import { useEffect, useState } from 'react';
import {
  Check,
  CreditCard,
  ShieldCheck,
  Smartphone,
  Building2,
  AlertTriangle,
  Phone,
  MessageCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  buildTelUpgradeUrl,
  buildWhatsAppUpgradeUrl,
  extractLocalDigits,
} from '../lib/upgradeContact';
import type { AuthUser, LanguageCode, PlanInfo } from '../types';

interface PricingCheckoutViewProps {
  plans: PlanInfo[];
  user: AuthUser | null;
  gatewayConfigured: boolean;
  initialPlan?: 'FREE' | 'PRO' | 'PRO_PLUS';
  upgradePhone?: string;
  language?: LanguageCode;
  onRequireAuth: () => void;
  onPlanActivated: () => void;
}

interface PaymentRecord {
  id: string;
  plan_code: string;
  amount_inr: number;
  currency: string;
  payment_method: string;
  gateway_order_id: string;
  gateway_payment_id: string | null;
  status: string;
  mode: string;
  created_at: string;
}

export function PricingCheckoutView({
  plans,
  user,
  gatewayConfigured,
  initialPlan,
  upgradePhone,
  language = 'en',
  onRequireAuth,
  onPlanActivated,
}: PricingCheckoutViewProps) {
  const [selectedPlan, setSelectedPlan] = useState<'PRO' | 'PRO_PLUS'>(
    initialPlan === 'PRO_PLUS' ? 'PRO_PLUS' : 'PRO'
  );
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [upiApp, setUpiApp] = useState('Google Pay / PhonePe / BHIM UPI');
  const [pendingOrder, setPendingOrder] = useState<{
    orderId: string;
    amountInr: number;
    planName: string;
    mode: 'live' | 'test';
    keyId: string | null;
  } | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadHistory() {
    if (!user) return;
    try {
      const res = await apiFetch<{ payments: PaymentRecord[] }>('/api/student/dashboard');
      setPayments(res.payments || []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadHistory();
  }, [user]);

  async function handleStartOrder(planCode: 'FREE' | 'PRO' | 'PRO_PLUS') {
    setError('');
    setStatusMsg('');
    if (!user) {
      onRequireAuth();
      return;
    }
    if (planCode === 'FREE') {
      setStatusMsg('Your account already includes Free Starter access (₹0).');
      return;
    }

    setSelectedPlan(planCode);
    setBusy(true);
    try {
      const order = await apiFetch<{
        orderId: string;
        amountInr: number;
        planName: string;
        mode: 'live' | 'test';
        keyId: string | null;
      }>('/api/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({ planCode, paymentMethod }),
      });
      setPendingOrder(order);
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initiate order.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyTestSandbox() {
    if (!pendingOrder) return;
    setBusy(true);
    setError('');
    try {
      const signed = await apiFetch<{ orderId: string; paymentId: string; signature: string }>(
        '/api/payments/test-sandbox-sign',
        {
          method: 'POST',
          body: JSON.stringify({ orderId: pendingOrder.orderId }),
        }
      );
      await apiFetch('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify(signed),
      });
      setStatusMsg(
        `Server signature verified (${pendingOrder.mode.toUpperCase()} MODE). ${pendingOrder.planName} activated for 30 days!`
      );
      setPendingOrder(null);
      await loadHistory();
      onPlanActivated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Server verification failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulateFailure() {
    if (!pendingOrder) return;
    setBusy(true);
    try {
      await apiFetch('/api/payments/fail', {
        method: 'POST',
        body: JSON.stringify({ orderId: pendingOrder.orderId }),
      });
      setError('Payment was declined or cancelled. Membership was NOT changed.');
      setPendingOrder(null);
      await loadHistory();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-purple-700">Memberships &amp; Direct Upgrade</p>
          <h1 className="font-display mt-1 text-3xl font-bold text-slate-950">
            Upgrade Your ZUVORA Plan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Click Upgrade on any plan below to connect directly with our team at{' '}
            <strong className="font-mono-num text-slate-950">{extractLocalDigits(upgradePhone)}</strong>{' '}
            for instant plan activation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={buildWhatsAppUpgradeUrl({
              phone: upgradePhone,
              planName: 'ZUVORA PRO',
              studentName: user?.fullName,
              studentEmail: user?.email,
              language,
            })}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            WhatsApp {extractLocalDigits(upgradePhone)}
          </a>
          <a
            href={buildTelUpgradeUrl(upgradePhone)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Phone className="h-3.5 w-3.5 text-blue-600" />
            Call {extractLocalDigits(upgradePhone)}
          </a>
        </div>
      </div>

      {statusMsg && (
        <div className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* Plans */}
      <div className="grid gap-6 lg:grid-cols-3">
        {plans.map((plan) => (
          <div key={plan.code} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
            <div>
              <p className="text-xs font-semibold text-blue-700">{plan.code.replace('_', '+')}</p>
              <h2 className="font-display mt-1 text-xl font-bold text-slate-950">{plan.name}</h2>
              <p className="mt-3 font-mono-num text-3xl font-bold text-slate-950">
                ₹{plan.price_inr}
                <span className="text-xs font-normal text-slate-500">
                  {plan.price_inr === 0 ? ' / forever' : ' / month'}
                </span>
              </p>
              <ul className="mt-5 space-y-2 text-xs text-slate-700">
                {plan.features.map((f, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 text-blue-600 shrink-0" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
            {plan.price_inr === 0 ? (
              <button
                onClick={() => handleStartOrder(plan.code)}
                disabled={busy}
                className="mt-6 w-full rounded-lg border border-slate-300 bg-white py-2.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
              >
                Current Base Tier
              </button>
            ) : (
              <div className="mt-6 space-y-2">
                <a
                  href={buildWhatsAppUpgradeUrl({
                    phone: upgradePhone,
                    planName: plan.name,
                    priceInr: plan.price_inr,
                    studentName: user?.fullName,
                    studentEmail: user?.email,
                    language,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Upgrade {plan.name} (₹{plan.price_inr}) · {extractLocalDigits(upgradePhone)}
                </a>
                <a
                  href={buildTelUpgradeUrl(upgradePhone)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Phone className="h-3.5 w-3.5 text-blue-600" />
                  Call {extractLocalDigits(upgradePhone)}
                </a>
                {gatewayConfigured && (
                  <button
                    onClick={() => handleStartOrder(plan.code)}
                    disabled={busy}
                    className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    Pay Online (₹{plan.price_inr})
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Checkout Panel when order initiated */}
      {pendingOrder && (
        <div className="mt-8 rounded-xl border border-blue-600 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <p className="text-xs font-semibold text-blue-700">
                Order Created · {pendingOrder.orderId}
              </p>
              <h3 className="font-display text-lg font-bold text-slate-950">
                Complete Payment for {pendingOrder.planName} —{' '}
                <span className="font-mono-num">₹{pendingOrder.amountInr}</span>
              </h3>
            </div>
            <span className="text-xs font-semibold text-purple-700">
              {pendingOrder.mode === 'live' ? 'Razorpay Live Order' : 'Razorpay Test Mode'}
            </span>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {[
              { id: 'upi', label: 'UPI (GPay / PhonePe / BHIM)', icon: Smartphone },
              { id: 'card', label: 'Credit / Debit Cards', icon: CreditCard },
              { id: 'netbanking', label: 'Net Banking (India)', icon: Building2 },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  onClick={() => setPaymentMethod(m.id as typeof paymentMethod)}
                  className={`flex items-center gap-2.5 rounded-lg border p-3 text-left text-xs font-semibold ${
                    paymentMethod === m.id
                      ? 'border-blue-600 bg-blue-50 text-slate-950'
                      : 'border-slate-200 text-slate-700'
                  }`}
                >
                  <Icon className="h-4 w-4 text-blue-600 shrink-0" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {paymentMethod === 'upi' && (
            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700">UPI App</label>
              <select
                value={upiApp}
                onChange={(e) => setUpiApp(e.target.value)}
                className="mt-1 w-full max-w-sm rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option>Google Pay / PhonePe / BHIM UPI</option>
                <option>Paytm UPI</option>
                <option>Amazon Pay UPI</option>
              </select>
            </div>
          )}

          {pendingOrder.mode === 'test' && (
            <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4" />
                Merchant Test Mode Active
              </p>
              <p className="mt-1">
                Razorpay merchant API credentials are not yet attached in server secrets. You can
                verify server-side cryptographic signature checking using Test Sandbox mode below,
                or cancel/fail the payment safely.
              </p>
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              onClick={handleVerifyTestSandbox}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <ShieldCheck className="h-4 w-4" />
              Verify &amp; Pay ₹{pendingOrder.amountInr} ({pendingOrder.mode.toUpperCase()})
            </button>
            <button
              onClick={handleSimulateFailure}
              disabled={busy}
              className="rounded-lg border border-red-300 px-4 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              Simulate Failed / Cancelled Payment
            </button>
          </div>
        </div>
      )}

      {/* Payment History */}
      {user && (
        <div className="mt-10 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-display text-base font-bold text-slate-950">Payment History</h2>
          {payments.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No payment orders created yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Order ID</th>
                    <th className="py-2 pr-4">Plan</th>
                    <th className="py-2 pr-4">Amount</th>
                    <th className="py-2 pr-4">Method</th>
                    <th className="py-2 pr-4">Mode</th>
                    <th className="py-2 pr-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="font-mono-num py-2.5 pr-4 text-slate-700">
                        {p.gateway_order_id}
                      </td>
                      <td className="py-2.5 pr-4 font-semibold">{p.plan_code}</td>
                      <td className="font-mono-num py-2.5 pr-4">₹{p.amount_inr}</td>
                      <td className="py-2.5 pr-4 uppercase">{p.payment_method}</td>
                      <td className="py-2.5 pr-4 uppercase">{p.mode}</td>
                      <td className="py-2.5 pr-4 font-semibold uppercase">{p.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
