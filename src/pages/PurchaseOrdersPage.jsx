import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Plus } from 'lucide-react';
import { supabase, getErrorMessage } from '../lib/supabase';
import { formatDate, formatINR } from '../lib/formatters';
import { recordAdminActivity } from '../lib/audit';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { PageHeader } from '../layouts/PageHeader';
import { DataTable } from '../components/ui/DataTable';
import { Button } from '../components/ui/Button';
import { Badge, statusToTone } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { Input, Select, Textarea } from '../components/ui/FormFields';

export function PurchaseOrdersPage() {
  const { user, hasPermission } = useAuth();
  const canWrite = hasPermission('inventory.write') || hasPermission('suppliers.write');
  const toast = useToast();

  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [variants, setVariants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    supplier_id: '',
    expected_date: '',
    variant_id: '',
    ordered_qty: '50',
    unit_cost: '30',
    batch_number: '',
    manufacturing_date: '',
    expiry_date: '',
    notes: '',
  });

  const loadData = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [poRes, supRes, varRes] = await Promise.all([
        supabase
          .from('purchase_orders')
          .select('*, suppliers(business_name), purchase_order_items(*, product_variants(sku, variant_name, products(title)))')
          .order('created_at', { ascending: false }),
        supabase.from('suppliers').select('id, business_name').eq('is_archived', false).order('business_name'),
        supabase
          .from('product_variants')
          .select('id, product_id, sku, variant_name, products!inner(title, is_archived)')
          .eq('is_archived', false)
          .eq('products.is_archived', false),
      ]);
      if (poRes.error) throw poRes.error;
      setOrders(poRes.data || []);
      setSuppliers(supRes.data || []);
      setVariants(varRes.data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreatePo = async (e) => {
    e.preventDefault();
    const variant = variants.find((v) => v.id === form.variant_id);
    if (!form.supplier_id || !variant || !form.expiry_date) {
      toast.warning('Select supplier, product variant, and expected batch expiry date.');
      return;
    }
    setSaving(true);
    try {
      const qty = Math.max(1, Number(form.ordered_qty));
      const cost = Math.max(0, Number(form.unit_cost));
      const subtotal = qty * cost;
      const poNumber = `PO-${Date.now().toString().slice(-6)}`;

      const { data: po, error: poErr } = await supabase
        .from('purchase_orders')
        .insert({
          po_number: poNumber,
          supplier_id: form.supplier_id,
          status: 'ordered',
          expected_date: form.expected_date || null,
          subtotal_amount: subtotal,
          total_amount: subtotal,
          notes: form.notes.trim() || null,
          created_by: user?.id || null,
        })
        .select('*')
        .single();
      if (poErr) throw poErr;

      const { error: itemErr } = await supabase.from('purchase_order_items').insert({
        purchase_order_id: po.id,
        product_id: variant.product_id,
        variant_id: variant.id,
        ordered_qty: qty,
        unit_cost: cost,
        batch_number: form.batch_number.trim() || null,
        manufacturing_date: form.manufacturing_date || null,
        expiry_date: form.expiry_date,
      });
      if (itemErr) throw itemErr;

      await recordAdminActivity('purchase_order.created', 'purchase_order', po.id, { po_number: poNumber });
      toast.success('Purchase Order created', poNumber);
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error('Failed to create Purchase Order', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReceivePo = async (po) => {
    setSaving(true);
    try {
      const { error: rpcErr } = await supabase.rpc('receive_purchase_order_tx', {
        p_purchase_order_id: po.id,
      });
      if (rpcErr) throw rpcErr;
      toast.success('Stock Received into Batches', `${po.po_number} added to FEFO inventory.`);
      loadData();
    } catch (err) {
      toast.error('Failed to receive PO', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      key: 'po_number',
      label: 'PO Number & Supplier',
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-bold text-textPrimary">{r.po_number}</p>
          <p className="text-xs text-textSecondary">{r.suppliers?.business_name || '—'}</p>
        </div>
      ),
    },
    {
      key: 'items',
      label: 'Items & Batch',
      render: (r) => (
        <div className="text-xs">
          {(r.purchase_order_items || []).map((it) => (
            <p key={it.id}>
              {it.product_variants?.products?.title} ({it.ordered_qty} units) · Exp {it.expiry_date ? formatDate(it.expiry_date) : '—'}
            </p>
          ))}
        </div>
      ),
    },
    {
      key: 'total',
      label: 'Total Cost',
      render: (r) => <span className="font-semibold tabular-nums">{formatINR(r.total_amount)}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Badge tone={statusToTone(r.status)}>{r.status}</Badge>,
    },
    {
      key: 'actions',
      label: 'Action',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (r) =>
        canWrite && r.status !== 'received' && r.status !== 'cancelled' ? (
          <Button size="sm" onClick={() => handleReceivePo(r)} loading={saving}>
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" /> Receive Stock
            </span>
          </Button>
        ) : null,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Supplier Purchase Orders"
        subtitle="Record supplier procurement orders and receive stock directly into batch-wise FEFO inventory."
        breadcrumbs={[{ label: 'Inventory' }, { label: 'Purchase Orders' }]}
        actions={
          canWrite && (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <span className="inline-flex items-center gap-1.5">
                <Plus className="h-4 w-4" /> New Purchase Order
              </span>
            </Button>
          )
        }
      />

      <DataTable
        columns={columns}
        rows={orders}
        loading={loading}
        error={error}
        onRetry={loadData}
        emptyTitle="No purchase orders recorded"
        emptyDescription="Create a Purchase Order to replenish spice batches from suppliers."
        emptyIcon={ClipboardCheck}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Supplier Purchase Order" maxWidth="max-w-lg">
        <form onSubmit={handleCreatePo} className="space-y-4">
          <Select
            id="po-supplier"
            label="Supplier"
            required
            value={form.supplier_id}
            onChange={(e) => setForm((f) => ({ ...f, supplier_id: e.target.value }))}
          >
            <option value="">Select supplier...</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.business_name}</option>
            ))}
          </Select>

          <Select
            id="po-var"
            label="Spice Variant"
            required
            value={form.variant_id}
            onChange={(e) => setForm((f) => ({ ...f, variant_id: e.target.value }))}
          >
            <option value="">Select variant...</option>
            {variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.products?.title} — {v.variant_name} ({v.sku})
              </option>
            ))}
          </Select>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              id="po-qty"
              type="number"
              min="1"
              required
              label="Ordered Quantity"
              value={form.ordered_qty}
              onChange={(e) => setForm((f) => ({ ...f, ordered_qty: e.target.value }))}
            />
            <Input
              id="po-cost"
              type="number"
              step="0.01"
              min="0"
              required
              label="Unit Cost (INR)"
              value={form.unit_cost}
              onChange={(e) => setForm((f) => ({ ...f, unit_cost: e.target.value }))}
            />
            <Input
              id="po-batch"
              label="Batch # (Optional auto)"
              value={form.batch_number}
              onChange={(e) => setForm((f) => ({ ...f, batch_number: e.target.value }))}
            />
            <Input
              id="po-exp"
              type="date"
              required
              label="Batch Expiry Date"
              value={form.expiry_date}
              onChange={(e) => setForm((f) => ({ ...f, expiry_date: e.target.value }))}
            />
            <Input
              id="po-mfg"
              type="date"
              label="Batch MFG Date"
              value={form.manufacturing_date}
              onChange={(e) => setForm((f) => ({ ...f, manufacturing_date: e.target.value }))}
            />
            <Input
              id="po-expected"
              type="date"
              label="Expected Delivery"
              value={form.expected_date}
              onChange={(e) => setForm((f) => ({ ...f, expected_date: e.target.value }))}
            />
          </div>

          <Textarea
            id="po-notes"
            label="Notes"
            rows={2}
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          />

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Create Purchase Order</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
