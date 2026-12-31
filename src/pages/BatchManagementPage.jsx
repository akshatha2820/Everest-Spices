import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, Download, Plus, ShieldAlert } from 'lucide-react';
import { supabase, getErrorMessage } from '../lib/supabase';
import { formatDate, formatINR } from '../lib/formatters';
import { recordAdminActivity } from '../lib/audit';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { PageHeader } from '../layouts/PageHeader';
import { DataTable } from '../components/ui/DataTable';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { Input, Select, Textarea } from '../components/ui/FormFields';

export function BatchManagementPage({ defaultFilter = 'all' }) {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('inventory.write');
  const toast = useToast();

  const [batches, setBatches] = useState([]);
  const [variants, setVariants] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [defaultLocationId, setDefaultLocationId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState(defaultFilter);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    variant_id: '',
    supplier_id: '',
    batch_number: '',
    manufacturing_date: '',
    expiry_date: '',
    quantity_on_hand: '',
    unit_cost: '',
    notes: '',
  });

  useEffect(() => {
    setFilterMode(defaultFilter);
  }, [defaultFilter]);

  const loadData = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [bRes, vRes, sRes, lRes] = await Promise.all([
        supabase
          .from('inventory_batches')
          .select('*, suppliers(business_name), product_variants(id, sku, variant_name, products(title))')
          .order('expiry_date', { ascending: true }),
        supabase
          .from('product_variants')
          .select('id, sku, variant_name, products!inner(title, is_archived)')
          .eq('is_archived', false)
          .eq('products.is_archived', false)
          .order('created_at', { ascending: false }),
        supabase.from('suppliers').select('id, business_name').eq('is_archived', false).order('business_name'),
        supabase.from('inventory_locations').select('id').eq('is_default', true).maybeSingle(),
      ]);
      if (bRes.error) throw bRes.error;
      setBatches(bRes.data || []);
      setVariants(vRes.data || []);
      setSuppliers(sRes.data || []);
      setDefaultLocationId(lRes.data?.id || null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const soonIso = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return batches.filter((b) => {
      const isExpired = b.status === 'expired' || String(b.expiry_date) <= todayIso;
      const isExpiring = !isExpired && String(b.expiry_date) <= soonIso && b.quantity_on_hand > 0;
      if (filterMode === 'expiring' && !isExpiring) return false;
      if (filterMode === 'expired' && !isExpired) return false;
      if (filterMode === 'active' && (isExpired || b.status !== 'active')) return false;
      if (!q) return true;
      return (
        b.batch_number.toLowerCase().includes(q) ||
        (b.product_variants?.products?.title || '').toLowerCase().includes(q) ||
        (b.product_variants?.sku || '').toLowerCase().includes(q)
      );
    });
  }, [batches, search, filterMode, todayIso, soonIso]);

  const handleCreateBatch = async (e) => {
    e.preventDefault();
    if (!form.variant_id || !form.batch_number.trim() || !form.expiry_date || !form.quantity_on_hand) {
      toast.warning('Variant, Batch Number, Expiry Date, and Quantity are required.');
      return;
    }
    setSaving(true);
    try {
      const qty = Math.max(0, Number(form.quantity_on_hand));
      const isAlreadyExpired = form.expiry_date <= todayIso;
      const payload = {
        variant_id: form.variant_id,
        location_id: defaultLocationId,
        supplier_id: form.supplier_id || null,
        batch_number: form.batch_number.trim().toUpperCase(),
        manufacturing_date: form.manufacturing_date || null,
        expiry_date: form.expiry_date,
        quantity_received: qty,
        quantity_on_hand: qty,
        reserved_quantity: 0,
        unit_cost: form.unit_cost !== '' ? Number(form.unit_cost) : null,
        status: isAlreadyExpired ? 'expired' : 'active',
        notes: form.notes.trim() || null,
      };
      const { error: insErr } = await supabase.from('inventory_batches').insert(payload);
      if (insErr) throw insErr;

      const { error: syncErr } = await supabase.rpc('sync_variant_balance_from_batches', {
        p_variant_id: form.variant_id,
        p_location_id: defaultLocationId,
      });
      if (syncErr) throw syncErr;

      await recordAdminActivity('batch.created', 'inventory_batch', payload.batch_number, payload);
      toast.success('Batch recorded & FEFO stock synced');
      setModalOpen(false);
      setForm({
        variant_id: '',
        supplier_id: '',
        batch_number: '',
        manufacturing_date: '',
        expiry_date: '',
        quantity_on_hand: '',
        unit_cost: '',
        notes: '',
      });
      loadData();
    } catch (err) {
      toast.error('Failed to add batch', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleBatchStatus = async (batch, nextStatus) => {
    setSaving(true);
    try {
      const { error: uErr } = await supabase
        .from('inventory_batches')
        .update({ status: nextStatus })
        .eq('id', batch.id);
      if (uErr) throw uErr;

      const { error: syncErr } = await supabase.rpc('sync_variant_balance_from_batches', {
        p_variant_id: batch.variant_id,
        p_location_id: batch.location_id || defaultLocationId,
      });
      if (syncErr) throw syncErr;

      await recordAdminActivity('batch.status_updated', 'inventory_batch', batch.id, { nextStatus });
      toast.success(`Batch marked ${nextStatus}`);
      loadData();
    } catch (err) {
      toast.error('Failed to update batch', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    const header = ['Batch Number', 'Product', 'Variant', 'SKU', 'MFG Date', 'Expiry Date', 'On Hand', 'Reserved', 'Status'];
    const lines = filtered.map((b) => [
      b.batch_number,
      b.product_variants?.products?.title || '',
      b.product_variants?.variant_name || '',
      b.product_variants?.sku || '',
      b.manufacturing_date || '',
      b.expiry_date,
      b.quantity_on_hand,
      b.reserved_quantity,
      b.status,
    ]);
    const csv = [header, ...lines].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `everest-batches-${filterMode}-${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns = [
    {
      key: 'batch_number',
      label: 'Batch & Product',
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-bold text-textPrimary">{r.batch_number}</p>
          <p className="text-xs font-semibold text-textSecondary">
            {r.product_variants?.products?.title || 'Product'} · {r.product_variants?.variant_name}
          </p>
        </div>
      ),
    },
    {
      key: 'dates',
      label: 'MFG & Expiry (FEFO)',
      render: (r) => {
        const isExpired = r.status === 'expired' || String(r.expiry_date) <= todayIso;
        const isSoon = !isExpired && String(r.expiry_date) <= soonIso;
        return (
          <div className="text-xs">
            <p className="text-textMuted">MFG: {r.manufacturing_date ? formatDate(r.manufacturing_date) : '—'}</p>
            <p className={`font-semibold ${isExpired ? 'text-danger' : isSoon ? 'text-warning' : 'text-success'}`}>
              EXP: {formatDate(r.expiry_date)}
            </p>
          </div>
        );
      },
    },
    {
      key: 'qty',
      label: 'On Hand / Reserved',
      render: (r) => (
        <span className="text-xs font-semibold tabular-nums">
          {r.quantity_on_hand} / {r.reserved_quantity}
        </span>
      ),
    },
    {
      key: 'cost',
      label: 'Unit Cost',
      render: (r) => <span className="text-xs tabular-nums">{r.unit_cost != null ? formatINR(r.unit_cost) : '—'}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => {
        const isExpired = r.status === 'expired' || String(r.expiry_date) <= todayIso;
        if (isExpired) return <Badge tone="danger">Expired (Blocked)</Badge>;
        if (String(r.expiry_date) <= soonIso && r.quantity_on_hand > 0) return <Badge tone="warning">Expiring ≤30d</Badge>;
        if (r.status === 'quarantined') return <Badge tone="warning">Quarantined</Badge>;
        if (r.status === 'depleted' || r.quantity_on_hand === 0) return <Badge tone="neutral">Depleted</Badge>;
        return <Badge tone="success">Active (FEFO)</Badge>;
      },
    },
    {
      key: 'actions',
      label: 'Action',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (r) =>
        canWrite && r.status === 'active' ? (
          <Button size="sm" variant="secondary" disabled={saving} onClick={() => handleBatchStatus(r, 'quarantined')}>
            <span className="inline-flex items-center gap-1">
              <ShieldAlert className="h-3.5 w-3.5" /> Quarantine
            </span>
          </Button>
        ) : null,
    },
  ];

  return (
    <div>
      <PageHeader
        title={defaultFilter === 'expiring' ? 'Expiry & Shelf-Life Management' : 'Batch-Wise Inventory (FEFO)'}
        subtitle="Earliest non-expired batches are allocated first; expired batches are automatically blocked from customer checkout."
        breadcrumbs={[{ label: 'Inventory' }, { label: defaultFilter === 'expiring' ? 'Expiry Alerts' : 'Batches' }]}
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={exportCsv}>
              <span className="inline-flex items-center gap-1.5">
                <Download className="h-4 w-4" /> Export CSV
              </span>
            </Button>
            {canWrite && (
              <Button size="sm" onClick={() => setModalOpen(true)}>
                <span className="inline-flex items-center gap-1.5">
                  <Plus className="h-4 w-4" /> Add Batch
                </span>
              </Button>
            )}
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { id: 'all', label: 'All Batches' },
          { id: 'active', label: 'Active Non-Expired' },
          { id: 'expiring', label: 'Expiring ≤ 30 Days' },
          { id: 'expired', label: 'Expired (Blocked)' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterMode(tab.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              filterMode === tab.id ? 'bg-accent text-accentText' : 'border border-border bg-surface1 text-textSecondary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <DataTable
        columns={columns}
        rows={filtered}
        loading={loading}
        error={error}
        onRetry={loadData}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search batch number, spice name, or SKU..."
        emptyTitle="No batches found"
        emptyDescription="Add stock batches or receive a supplier Purchase Order to track expiry and FEFO."
        emptyIcon={CalendarClock}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Inventory Batch" maxWidth="max-w-lg">
        <form onSubmit={handleCreateBatch} className="space-y-4">
          <Select
            id="batch-var"
            label="Product Variant"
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
              id="batch-num"
              label="Batch Number"
              required
              placeholder="e.g. EVR-B2026-01"
              value={form.batch_number}
              onChange={(e) => setForm((f) => ({ ...f, batch_number: e.target.value }))}
            />
            <Select
              id="batch-sup"
              label="Supplier (Optional)"
              value={form.supplier_id}
              onChange={(e) => setForm((f) => ({ ...f, supplier_id: e.target.value }))}
            >
              <option value="">Select supplier...</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.business_name}</option>
              ))}
            </Select>
            <Input
              id="batch-mfg"
              type="date"
              label="Manufacturing Date"
              value={form.manufacturing_date}
              onChange={(e) => setForm((f) => ({ ...f, manufacturing_date: e.target.value }))}
            />
            <Input
              id="batch-exp"
              type="date"
              label="Expiry Date"
              required
              value={form.expiry_date}
              onChange={(e) => setForm((f) => ({ ...f, expiry_date: e.target.value }))}
            />
            <Input
              id="batch-qty"
              type="number"
              min="1"
              required
              label="Quantity Received"
              value={form.quantity_on_hand}
              onChange={(e) => setForm((f) => ({ ...f, quantity_on_hand: e.target.value }))}
            />
            <Input
              id="batch-cost"
              type="number"
              step="0.01"
              min="0"
              label="Unit Cost (INR)"
              value={form.unit_cost}
              onChange={(e) => setForm((f) => ({ ...f, unit_cost: e.target.value }))}
            />
          </div>

          <Textarea
            id="batch-notes"
            label="Notes"
            rows={2}
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          />

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Save Batch</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
