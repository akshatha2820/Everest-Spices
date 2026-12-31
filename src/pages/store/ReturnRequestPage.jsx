import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileText, ImagePlus, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { getErrorMessage, supabase } from '../../lib/supabase';
import { formatDateTime, formatINR } from '../../lib/formatters';
import { env } from '../../config/env';
import { Badge, statusToTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Select, Textarea } from '../../components/ui/FormFields';
import { EmptyState, LoadingSkeleton } from '../../components/ui/StateViews';

const STATUS_LABELS = {
  pending: 'Submitted',
  submitted: 'Submitted',
  under_review: 'Under Review',
  approved: 'Approved',
  rejected: 'Rejected',
  pickup_scheduled: 'Pickup Scheduled',
  received: 'Received',
  replacement_in_progress: 'Replacement in Progress',
  refund_initiated: 'Refund Initiated',
  refunded: 'Refunded',
  resolved: 'Resolved',
};

export function ReturnRequestPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const preselectedOrderId = searchParams.get('orderId') || '';

  const [deliveredOrders, setDeliveredOrders] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [files, setFiles] = useState([]);

  const [form, setForm] = useState({
    order_id: preselectedOrderId,
    order_item_id: '',
    reason: 'damaged_packaging',
    requested_resolution: 'replacement',
    description: '',
  });

  const loadData = useCallback(async () => {
    if (!supabase || !env.isConfigured || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [{ data: ords }, { data: reqs }] = await Promise.all([
        supabase
          .from('orders')
          .select('id, order_number, grand_total, placed_at, order_items(id, product_title_snapshot, variant_description_snapshot, sku_snapshot, quantity, line_total)')
          .eq('customer_id', user.id)
          .eq('status', 'delivered')
          .order('placed_at', { ascending: false }),
        supabase
          .from('return_requests')
          .select('*, orders(order_number)')
          .eq('customer_id', user.id)
          .order('created_at', { ascending: false }),
      ]);
      const list = ords || [];
      setDeliveredOrders(list);
      setRequests(reqs || []);
      if (list.length > 0) {
        setForm((f) => {
          const chosenOrder = list.find((o) => o.id === (preselectedOrderId || f.order_id)) || list[0];
          const firstItem = chosenOrder?.order_items?.[0]?.id || '';
          return {
            ...f,
            order_id: f.order_id || chosenOrder.id,
            order_item_id: f.order_item_id || firstItem,
          };
        });
      }
    } catch (err) {
      toast.error('Failed to load return data', getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [user, preselectedOrderId, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeOrder = useMemo(
    () => deliveredOrders.find((o) => o.id === form.order_id) || null,
    [deliveredOrders, form.order_id]
  );

  const activeItems = useMemo(() => activeOrder?.order_items || [], [activeOrder]);

  const selectedItem = useMemo(
    () => activeItems.find((it) => it.id === form.order_item_id) || activeItems[0] || null,
    [activeItems, form.order_item_id]
  );

  const handleFilePick = (e) => {
    const picked = Array.from(e.target.files || []).slice(0, 3);
    setFiles(picked);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.order_id) {
      toast.warning('Select a delivered order.');
      return;
    }
    if (!form.description.trim()) {
      toast.warning('Please describe the issue or batch details.');
      return;
    }

    setSubmitting(true);
    try {
      const uploadedPaths = [];
      for (const file of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${user.id}/${Date.now()}-${safeName}`;
        const { error: upErr } = await supabase.storage
          .from('return-evidence')
          .upload(path, file, { upsert: false });
        if (upErr) {
          toast.warning('Photo upload skipped', `${file.name}: ${upErr.message}`);
        } else {
          uploadedPaths.push(path);
        }
      }

      const reqNum = `RET-${Date.now().toString().slice(-6)}`;
      const itemSnapshot = selectedItem
        ? [
            {
              order_item_id: selectedItem.id,
              product_title: selectedItem.product_title_snapshot || selectedItem.product_title,
              weight_display: selectedItem.variant_description_snapshot || selectedItem.sku_snapshot,
              quantity: selectedItem.quantity,
              line_total: selectedItem.line_total,
            },
          ]
        : [];
      const refundAmount = Number(selectedItem?.line_total || activeOrder?.grand_total || 0);

      const extendedPayload = {
        request_number: reqNum,
        order_id: form.order_id,
        order_item_id: selectedItem?.id || null,
        customer_id: user.id,
        reason: form.reason,
        requested_resolution: form.requested_resolution,
        description: form.description.trim(),
        items_snapshot: itemSnapshot,
        evidence_urls: uploadedPaths,
        refund_amount: refundAmount,
        status: 'submitted',
      };

      let { error: insErr } = await supabase.from('return_requests').insert(extendedPayload);

      // Safe fallback if phase 8 migration has not been applied yet on Supabase
      if (insErr && /column|check constraint|violates check/i.test(insErr.message || '')) {
        const fallbackRes = await supabase.from('return_requests').insert({
          request_number: reqNum,
          order_id: form.order_id,
          customer_id: user.id,
          reason: form.reason,
          requested_resolution: form.requested_resolution,
          description: form.description.trim(),
          items_snapshot: itemSnapshot,
          refund_amount: refundAmount,
          status: 'pending',
        });
        insErr = fallbackRes.error;
      }

      if (insErr) throw insErr;
      toast.success('Return request submitted', `Request ${reqNum} has been logged for review.`);
      setForm((f) => ({ ...f, description: '' }));
      setFiles([]);
      loadData();
    } catch (err) {
      toast.error('Could not submit request', getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/account/orders" className="mb-1 inline-flex items-center gap-1 text-xs text-textMuted hover:text-accent">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to My Orders
          </Link>
          <h1 className="font-display text-2xl font-bold text-textPrimary">Return, Replacement &amp; Refund Requests</h1>
        </div>
        <Link
          to="/return-policy"
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface1 px-3 py-2 text-xs font-semibold text-textPrimary hover:border-accent hover:text-accent"
        >
          <FileText className="h-3.5 w-3.5" /> Read Spice Return Policy
        </Link>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card title="Raise Return / Help Request" className="lg:col-span-5">
            {deliveredOrders.length === 0 ? (
              <EmptyState
                icon={RotateCcw}
                title="No delivered orders eligible"
                description="Self-service return requests can be submitted once an order is delivered. For active shipment issues, please contact customer support."
                action={
                  <Link to="/contact">
                    <Button variant="secondary" size="sm">Contact Customer Support</Button>
                  </Link>
                }
              />
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <Select
                  id="ret-order"
                  label="Select Delivered Order"
                  value={form.order_id}
                  onChange={(e) => {
                    const nextOrder = deliveredOrders.find((o) => o.id === e.target.value);
                    setForm((f) => ({
                      ...f,
                      order_id: e.target.value,
                      order_item_id: nextOrder?.order_items?.[0]?.id || '',
                    }));
                  }}
                  options={deliveredOrders.map((o) => ({
                    value: o.id,
                    label: `${o.order_number} (${formatINR(o.grand_total)})`,
                  }))}
                />

                {activeItems.length > 0 && (
                  <Select
                    id="ret-item"
                    label="Select Affected Product"
                    value={form.order_item_id || activeItems[0]?.id || ''}
                    onChange={(e) => setForm((f) => ({ ...f, order_item_id: e.target.value }))}
                    options={activeItems.map((it) => ({
                      value: it.id,
                      label: `${it.product_title_snapshot || it.product_title} (${it.variant_description_snapshot || it.sku_snapshot || 'Std'}) × ${it.quantity} — ${formatINR(it.line_total)}`,
                    }))}
                  />
                )}

                <Select
                  id="ret-reason"
                  label="Complaint / Return Reason"
                  value={form.reason}
                  onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                  options={[
                    { value: 'damaged_packaging', label: 'Damaged / Torn Packaging' },
                    { value: 'wrong_item', label: 'Wrong Product or Weight Received' },
                    { value: 'near_expiry', label: 'Expired / Batch Expiry Issue' },
                    { value: 'missing_item', label: 'Missing Item in Parcel' },
                    { value: 'quality_issue', label: 'Quality or Seal Tampering Issue' },
                  ]}
                />

                <Select
                  id="ret-res"
                  label="Preferred Resolution"
                  value={form.requested_resolution}
                  onChange={(e) => setForm((f) => ({ ...f, requested_resolution: e.target.value }))}
                  options={[
                    { value: 'replacement', label: 'Fresh Replacement' },
                    { value: 'refund', label: 'Refund to Original Source' },
                  ]}
                />

                <Textarea
                  id="ret-desc"
                  label="Additional Details (Batch #, expiry print, or issue description)"
                  rows={3}
                  required
                  placeholder="Describe the issue clearly..."
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                />

                <div>
                  <label htmlFor="ret-files" className="mb-1.5 block text-xs font-semibold text-textSecondary">
                    Supporting Photos (optional, up to 3 images)
                  </label>
                  <label
                    htmlFor="ret-files"
                    className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface2 px-4 py-3 text-xs text-textSecondary hover:border-accent hover:text-accent"
                  >
                    <ImagePlus className="h-4 w-4" />
                    <span>{files.length ? `${files.length} image(s) selected` : 'Upload packet, seal, or batch photos'}</span>
                    <input
                      id="ret-files"
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      onChange={handleFilePick}
                    />
                  </label>
                  {files.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {files.map((f, idx) => (
                        <li key={f.name} className="flex items-center justify-between rounded bg-surface2 px-2.5 py-1 text-[11px] text-textPrimary">
                          <span className="truncate">{f.name}</span>
                          <button
                            type="button"
                            onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-textMuted hover:text-danger"
                            aria-label={`Remove ${f.name}`}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex items-start gap-2 rounded-lg border border-border bg-surface2 px-3 py-2 text-[11px] text-textSecondary">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                  <span>
                    Opened spice packs are only eligible for verified defective, wrong-item, or expired product claims in accordance with store food-safety policy.
                  </span>
                </div>

                <Button type="submit" loading={submitting} className="w-full">
                  Submit Return Request
                </Button>
              </form>
            )}
          </Card>

          <Card title="My Return &amp; Refund Requests" className="lg:col-span-7">
            {requests.length === 0 ? (
              <EmptyState title="No return requests" description="Your submitted return, replacement, or refund requests will appear here with live status tracking." />
            ) : (
              <ul className="divide-y divide-border">
                {requests.map((r) => {
                  const snapshotItem = Array.isArray(r.items_snapshot) ? r.items_snapshot[0] : null;
                  const statusLabel = STATUS_LABELS[r.status] || r.status;
                  return (
                    <li key={r.id} className="py-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-textPrimary">
                          {r.request_number} · {r.orders?.order_number}
                        </span>
                        <Badge tone={statusToTone(r.status)}>{statusLabel}</Badge>
                      </div>
                      {snapshotItem && (
                        <p className="mt-1 font-medium text-textPrimary">
                          Item: {snapshotItem.product_title}{' '}
                          {snapshotItem.weight_display ? `(${snapshotItem.weight_display})` : ''} × {snapshotItem.quantity}
                        </p>
                      )}
                      <p className="mt-1 text-textSecondary">
                        Reason: {r.reason.replace(/_/g, ' ')} · Preferred: {r.requested_resolution} · Claim: {formatINR(r.refund_amount)}
                      </p>
                      {r.description && <p className="mt-1 text-textMuted">&ldquo;{r.description}&rdquo;</p>}
                      {Array.isArray(r.evidence_urls) && r.evidence_urls.length > 0 && (
                        <p className="mt-1 text-[11px] text-accent">
                          {r.evidence_urls.length} supporting photo(s) attached
                        </p>
                      )}
                      {r.admin_note && (
                        <p className="mt-1.5 rounded bg-surface2 px-2.5 py-1.5 text-textPrimary">
                          Team Note: {r.admin_note}
                        </p>
                      )}
                      <p className="mt-1 text-[11px] text-textMuted">{formatDateTime(r.created_at)}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
