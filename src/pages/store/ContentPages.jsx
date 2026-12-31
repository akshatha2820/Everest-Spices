import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronDown, HelpCircle, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { EVEREST_FAQS } from '../../data/everestCatalog';
import { env } from '../../config/env';
import { getErrorMessage, supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/FormFields';

export function AboutPage() {
  return (
    <div className="mx-auto max-w-[1100px] space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div className="rounded-2xl bg-[#351006] p-8 text-[#FFF8EC] shadow-lg">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#EFAF25]">
          Our Spice Heritage &amp; Architecture
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold sm:text-4xl">
          About Everest Spices Reference Platform
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#F9E6C5]/90">
          Built as a full-stack Indian spices and grocery e-commerce platform inspired by Everest Spices’ iconic 7-category range — combining rich culinary storytelling with batch-wise FEFO inventory, GST compliance, Razorpay Test Mode checkout, and multi-portal operations.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="rounded-2xl border border-border bg-surface1 p-6">
          <h2 className="font-display text-lg font-bold text-textPrimary">7 Core Spice Ranges</h2>
          <p className="mt-2 text-xs leading-relaxed text-textSecondary">
            Blended Spices, Pure Spices, Asafoetida (Hing), Exotic Range, Paste, Tasteeto seasonings, and Eazy Chef mixes.
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface1 p-6">
          <h2 className="font-display text-lg font-bold text-textPrimary">FEFO Freshness Control</h2>
          <p className="mt-2 text-xs leading-relaxed text-textSecondary">
            Every stock batch records manufacturing date, expiry date, and quantity so oldest valid stock ships first and expired packs are never sold.
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface1 p-6">
          <h2 className="font-display text-lg font-bold text-textPrimary">Brand Authorization Notice</h2>
          <p className="mt-2 text-xs leading-relaxed text-textSecondary">
            This implementation uses original reference illustrations and clearly marked demonstration content unless authorized by the brand owner.
          </p>
        </div>
      </div>
    </div>
  );
}

export function ContactPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    name: '',
    email: user?.email || '',
    category: 'order_issue',
    subject: '',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.subject.trim() || !form.message.trim()) {
      toast.warning('Please enter both a subject and message.');
      return;
    }
    if (supabase && env.isConfigured && !user) {
      toast.info('Sign in required', 'Please sign in so our support desk can link and respond to your ticket.');
      return;
    }
    setSubmitting(true);
    try {
      const ticketNumber = `TKT-${Date.now().toString().slice(-6)}`;
      if (supabase && env.isConfigured && user) {
        const { data: ticket, error: tErr } = await supabase
          .from('support_tickets')
          .insert({
            ticket_number: ticketNumber,
            customer_id: user.id,
            subject: form.subject.trim(),
            category: form.category,
            priority: 'medium',
            status: 'open',
          })
          .select('*')
          .single();
        if (tErr) throw tErr;

        const { error: msgErr } = await supabase.from('support_ticket_messages').insert({
          ticket_id: ticket.id,
          sender_id: user.id,
          message: form.message.trim(),
          is_internal_note: false,
        });
        if (msgErr) throw msgErr;
      }
      setSubmittedTicket(ticketNumber);
      toast.success('Support request received', `Reference: ${ticketNumber}`);
      setForm({ name: '', email: user?.email || '', category: 'order_issue', subject: '', message: '' });
    } catch (err) {
      toast.error('Unable to submit ticket', getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-5">
          <h1 className="font-display text-3xl font-bold text-textPrimary">Contact &amp; Customer Support</h1>
          <p className="text-sm text-textSecondary">
            Need help with an order, spice batch inquiry, or return request? Reach out to our support desk.
          </p>
          <div className="space-y-3 rounded-2xl border border-border bg-surface1 p-5 text-xs text-textSecondary">
            <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-accent" /> support@everest-demo.example</p>
            <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-accent" /> Configurable in Admin Website Settings</p>
            <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-accent" /> Mumbai, Maharashtra (Default Supply Hub)</p>
          </div>
          {!user && (
            <p className="text-xs text-textMuted">
              Tip: <Link to="/login" className="font-semibold text-accent underline">Sign in</Link> before submitting so your ticket links directly to your customer account.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-surface1 p-6 shadow-sm lg:col-span-7">
          {submittedTicket ? (
            <div className="space-y-3 py-6 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
              <h2 className="font-display text-xl font-bold text-textPrimary">Ticket Submitted</h2>
              <p className="text-xs text-textSecondary">
                Your ticket <span className="font-mono font-bold">{submittedTicket}</span> has been logged with our support team.
              </p>
              <Button size="sm" onClick={() => setSubmittedTicket(null)}>Send Another Message</Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  id="contact-name"
                  label="Your Name"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                />
                <Input
                  id="contact-email"
                  type="email"
                  label="Email Address"
                  required
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                />
              </div>
              <Select
                id="contact-category"
                label="Topic"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                options={[
                  { value: 'order_issue', label: 'Order & Delivery Inquiry' },
                  { value: 'cancellation', label: 'Return / Cancellation Assistance' },
                  { value: 'product_query', label: 'Product / Batch Quality Query' },
                  { value: 'delivery', label: 'Delivery & Shipping Question' },
                  { value: 'account', label: 'Account & Payment Issue' },
                  { value: 'general', label: 'General Inquiry' },
                ]}
              />
              <Input
                id="contact-subject"
                label="Subject"
                required
                value={form.subject}
                onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
              />
              <Textarea
                id="contact-message"
                label="Message"
                rows={4}
                required
                value={form.message}
                onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
              />
              <Button type="submit" loading={submitting}>Submit Support Request</Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function FaqPage() {
  const [openIdx, setOpenIdx] = useState(0);
  return (
    <div className="mx-auto max-w-[900px] space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="text-center">
        <HelpCircle className="mx-auto h-8 w-8 text-accent" />
        <h1 className="mt-2 font-display text-3xl font-bold text-textPrimary">Frequently Asked Questions</h1>
      </div>
      <div className="space-y-3">
        {EVEREST_FAQS.map((item, idx) => (
          <div key={idx} className="overflow-hidden rounded-xl border border-border bg-surface1">
            <button
              type="button"
              onClick={() => setOpenIdx(openIdx === idx ? -1 : idx)}
              className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-semibold text-textPrimary"
            >
              <span>{item.q}</span>
              <ChevronDown className={`h-4 w-4 transition-transform ${openIdx === idx ? 'rotate-180' : ''}`} />
            </button>
            {openIdx === idx && (
              <div className="border-t border-border px-5 py-4 text-xs leading-relaxed text-textSecondary">
                {item.a}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function LegalPageShell({ title, updated, sections }) {
  return (
    <div className="mx-auto max-w-[900px] space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-border bg-surface1 p-6 sm:p-8">
        <div className="flex items-center gap-2 text-xs font-semibold text-success">
          <ShieldCheck className="h-4 w-4" /> Policy Document · Updated {updated}
        </div>
        <h1 className="mt-2 font-display text-3xl font-bold text-textPrimary">{title}</h1>
        <div className="mt-6 space-y-5">
          {sections.map((s) => (
            <section key={s.heading}>
              <h2 className="font-display text-lg font-bold text-textPrimary">{s.heading}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-textSecondary sm:text-sm">{s.body}</p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PrivacyPolicyPage() {
  return (
    <LegalPageShell
      title="Privacy Policy"
      updated="2026"
      sections={[
        {
          heading: '1. Data We Collect',
          body: 'We collect account details (name, email, phone), delivery addresses, order history, and GST invoice metadata strictly to fulfill orders and support requests.',
        },
        {
          heading: '2. Payment Security',
          body: 'All online transactions are processed via Razorpay Checkout and verified server-side. Card/UPI credentials are never stored on our servers or frontend code.',
        },
        {
          heading: '3. Access Control',
          body: 'Database access is protected by PostgreSQL Row Level Security (RLS), ensuring customers only access their own orders, addresses, and invoices.',
        },
      ]}
    />
  );
}

export function TermsPage() {
  return (
    <LegalPageShell
      title="Terms & Conditions"
      updated="2026"
      sections={[
        {
          heading: '1. Platform Usage & Brand Disclaimer',
          body: 'Unless official authorization is configured by the project owner, this storefront operates as a demonstration reference implementation inspired by Everest Spices.',
        },
        {
          heading: '2. Pricing, GST & Stock',
          body: 'All prices are in INR and follow configurable inclusive or exclusive GST rules. Orders allocate non-expired batches via FEFO; expired items are blocked automatically.',
        },
        {
          heading: '3. Cancellations & Returns',
          body: 'Unshipped orders may be cancelled per workflow rules. Delivered items can be submitted for return/refund review from the Customer Orders portal.',
        },
      ]}
    />
  );
}

export function ShippingPolicyPage() {
  return (
    <LegalPageShell
      title="Shipping & Delivery Policy"
      updated="2026"
      sections={[
        {
          heading: '1. Order Processing & Delivery Address',
          body: 'Customers enter or select their delivery address during checkout. Applicable shipping fees and Cash on Delivery (COD) availability are calculated based on configured store shipping rules.',
        },
        {
          heading: '2. Batch Freshness & Dispatch',
          body: 'Orders are packed using First-Expired-First-Out (FEFO) batch selection and tracked across Packed, Dispatched, In Transit, Out for Delivery, and Delivered stages.',
        },
      ]}
    />
  );
}

export function ReturnPolicyPage() {
  const workflowStatuses = [
    { label: 'Submitted', desc: 'Your complaint or return request has been logged against the order.' },
    { label: 'Under Review', desc: 'Our support & quality team is inspecting the order and photo evidence.' },
    { label: 'Approved / Rejected', desc: 'Eligibility decision confirmed based on food-safety & store policy.' },
    { label: 'Replacement in Progress', desc: 'Fresh replacement spice pack is queued for dispatch when approved.' },
    { label: 'Refund Initiated', desc: 'Approved refund submitted to original Razorpay payment source or COD settlement.' },
    { label: 'Refunded / Resolved', desc: 'Final closure recorded with transaction confirmation.' },
  ];

  return (
    <div className="mx-auto max-w-[960px] space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-border bg-surface1 p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-success">
            <ShieldCheck className="h-4 w-4" /> Packaged Food &amp; Spice Consumer Policy · Updated 2026
          </div>
          <Link to="/account/returns">
            <Button size="sm">
              Raise Return / Help Request
            </Button>
          </Link>
        </div>

        <h1 className="mt-3 font-display text-3xl font-bold text-textPrimary">
          Return, Replacement &amp; Refund Policy
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-textSecondary sm:text-sm">
          Because spices and blended masalas are sealed packaged food items governed by hygiene, food-safety, and consumer protection standards, opened or used packs are not eligible for return unless found defective, spoiled, or expired upon delivery. Specific claim-window durations are governed by store policy configured by the business owner.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface2/60 p-4">
            <h2 className="font-display text-base font-bold text-textPrimary">1. Damaged or Tampered Product</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-textSecondary">
              If a spice pack arrives torn, crushed, leaking, or with a broken seal, take clear photos of the damaged outer box, inner packet, and batch label, then submit a request from <strong>My Orders &rarr; Return / Refund</strong> for replacement or refund review.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface2/60 p-4">
            <h2 className="font-display text-base font-bold text-textPrimary">2. Wrong Product or Weight Received</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-textSecondary">
              If you received a different spice variant or pack weight (for example 50g instead of 100g), select the affected item in My Orders and upload an image showing the received pack and invoice.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface2/60 p-4">
            <h2 className="font-display text-base font-bold text-textPrimary">3. Expired Product Complaint</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-textSecondary">
              Our inventory system enforces FEFO batch allocation and blocks expired batches. In the rare event a packet arrives past its best-before/expiry date, upload a photo of the printed batch/expiry panel for priority replacement or full refund review.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface2/60 p-4">
            <h2 className="font-display text-base font-bold text-textPrimary">4. Missing Item Complaint</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-textSecondary">
              If one or more spice packs listed on your order invoice are missing from the delivered parcel, raise a Missing Item request inside My Orders or Contact Support with your Order Number and parcel photo.
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          <section>
            <h2 className="font-display text-lg font-bold text-textPrimary">5. Sealed vs. Opened Food Pack Eligibility</h2>
            <p className="mt-1 text-xs leading-relaxed text-textSecondary sm:text-sm">
              Unopened, intact, non-tampered items in original packaging may be reviewed per configured store return policy. Opened or partially consumed food packs cannot be accepted for general change-of-mind returns for food-safety compliance, except in verified quality, contamination, wrong-item, or expiry complaints.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-bold text-textPrimary">6. Refund Processing &amp; Request Tracking</h2>
            <p className="mt-1 text-xs leading-relaxed text-textSecondary sm:text-sm">
              Once a return or missing-item claim is verified and approved by our support/admin team, replacements are dispatched or refunds are initiated via Razorpay back to the original payment method (or settled per COD refund instructions). Processing timelines follow bank/payment-gateway settlement rules and your store&apos;s approved policy.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {workflowStatuses.map((st) => (
                <div key={st.label} className="rounded-lg border border-border bg-surface2/40 px-3 py-2">
                  <p className="text-xs font-bold text-textPrimary">{st.label}</p>
                  <p className="mt-0.5 text-[11px] text-textMuted">{st.desc}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-surface2/70 p-4">
            <h2 className="font-display text-base font-bold text-textPrimary">7. Customer Support &amp; Grievance Contact</h2>
            <p className="mt-1 text-xs text-textSecondary">
              Need help with an in-transit order or an urgent food-safety concern? Reach out via our{' '}
              <Link to="/contact" className="font-semibold text-accent underline">
                Customer Support Form
              </Link>{' '}
              or track all active claims in{' '}
              <Link to="/account/returns" className="font-semibold text-accent underline">
                Returns &amp; Refunds
              </Link>
              . Support phone/email details match your configured Contact Us page ({env.STORE_SUPPORT_EMAIL || 'configure support email in store settings'}).
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
