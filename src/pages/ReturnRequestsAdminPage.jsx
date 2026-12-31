import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { supabase, getErrorMessage } from '../lib/supabase';
import { formatDateTime, formatINR } from '../lib/formatters';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { PageHeader } from '../layouts/PageHeader';
import { DataTable } from '../components/ui/DataTable';
import { Badge, statusToTone } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Select, Textarea } from '../components/ui/FormFields';

export function ReturnRequestsAdminPage() {
  const { pathname } = useLocation();
  const isStaffPortal = pathname.startsWith('/staff');
  const { user, hasPermission } = useAuth();
  const canWrite = hasPermission('orders.write') || hasPermission('support.write');
  const toast = useToast();

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeReq, setActiveReq] = useState(null);
  const [statusVal, setStatusVal] = useState('approved');
  const [adminNote, setAdminNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from('return_requests')
        .select('*, orders(id, order_number, grand_total), profiles!return_requests_customer_id_fkey(full_name, email)')
        .order('created_at', { ascending: false });
      if (err) throw err;
      setRows(data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!activeReq) return;
    setSaving(true);
    try {
      const { error: uErr } = await supabase
        .from('return_requests')
        .update({
          status: statusVal,
          admin_note: adminNote.trim() || null,
          resolved_by: ['refunded', 'rejected', 'resolved'].includes(statusVal) ? user?.id : null,
          resolved_at: ['refunded', 'rejected', 'resolved'].includes(statusVal) ? new Date().toISOString() : null,
        })
        .eq('id', activeReq.id);
      if (uErr) throw uErr;
      toast.success('Return request updated');
      setActiveReq(null);
      loadData();
    } catch (err) {
      toast.error('Failed to update return', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      key: 'req',
      label: 'Request & Order',
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-bold text-textPrimary">{r.request_number}</p>
          <Link
            to={`${isStaffPortal ? '/staff' : '/admin'}/orders/${r.order_id}`}
            className="text-xs text-accent hover:underline"
          >
            {r.orders?.order_number}
          </Link>
        </div>
      ),
    },
    {
      key: 'customer',
      label: 'Customer',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium text-textPrimary">{r.profiles?.full_name || 'Customer'}</p>
          <p className="text-textMuted">{r.profiles?.email}</p>
        </div>
      ),
    },
    {
      key: 'reason',
      label: 'Reason & Resolution',
      render: (r) => (
        <div className="text-xs">
          <p className="capitalize">{r.reason.replace(/_/g, ' ')}</p>
          <p className="text-textMuted">Requested: {r.requested_resolution}</p>
        </div>
      ),
    },
    {
      key: 'amount',
      label: 'Amount',
      render: (r) => <span className="font-semibold tabular-nums">{formatINR(r.refund_amount)}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Badge tone={statusToTone(r.status)}>{r.status}</Badge>,
    },
    {
      key: 'created',
      label: 'Submitted',
      render: (r) => <span className="text-xs text-textMuted">{formatDateTime(r.created_at)}</span>,
    },
    {
      key: 'actions',
      label: 'Action',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (r) =>
        canWrite ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setActiveReq(r);
              setStatusVal(r.status);
              setAdminNote(r.admin_note || '');
            }}
          >
            Review
          </Button>
        ) : null,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Return & Refund Requests"
        subtitle="Inspect customer return claims, coordinate pickups, and track refunds."
        breadcrumbs={[{ label: 'Sales Operations' }, { label: 'Returns & Refunds' }]}
      />

      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        error={error}
        onRetry={loadData}
        emptyTitle="No return requests"
        emptyDescription="Customer return and refund submissions appear here."
        emptyIcon={RotateCcw}
      />

      <Modal open={Boolean(activeReq)} onClose={() => setActiveReq(null)} title={`Review ${activeReq?.request_number || ''}`}>
        <form onSubmit={handleUpdate} className="space-y-4">
          {Array.isArray(activeReq?.items_snapshot) && activeReq.items_snapshot.length > 0 && (
            <div className="rounded-lg border border-border bg-surface2 p-3 text-xs text-textPrimary">
              <strong>Affected Item:</strong>{' '}
              {activeReq.items_snapshot.map((it) => `${it.product_title} (${it.weight_display || 'Std'}) × ${it.quantity}`).join(', ')}
            </div>
          )}
          {activeReq?.description && (
            <div className="rounded-lg border border-border bg-surface2 p-3 text-xs text-textSecondary">
              <strong>Customer Note:</strong> {activeReq.description}
            </div>
          )}
          {Array.isArray(activeReq?.evidence_urls) && activeReq.evidence_urls.length > 0 && (
            <div className="rounded-lg border border-border bg-surface2 p-3 text-xs text-textSecondary">
              <strong>Supporting Evidence Paths:</strong>
              <ul className="mt-1 list-disc pl-4">
                {activeReq.evidence_urls.map((path) => (
                  <li key={path} className="break-all font-mono text-[11px]">{path}</li>
                ))}
              </ul>
            </div>
          )}
          <Select
            id="ret-adm-status"
            label="Update Status"
            value={statusVal}
            onChange={(e) => setStatusVal(e.target.value)}
            options={[
              { value: 'submitted', label: 'Submitted' },
              { value: 'pending', label: 'Pending / Submitted' },
              { value: 'under_review', label: 'Under Review' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Rejected' },
              { value: 'replacement_in_progress', label: 'Replacement in Progress' },
              { value: 'pickup_scheduled', label: 'Pickup Scheduled' },
              { value: 'received', label: 'Received at Warehouse' },
              { value: 'refund_initiated', label: 'Refund Initiated' },
              { value: 'refunded', label: 'Refunded' },
              { value: 'resolved', label: 'Resolved' },
            ]}
          />
          <Textarea
            id="ret-adm-note"
            label="Resolution Note (Visible to Customer)"
            rows={3}
            value={adminNote}
            onChange={(e) => setAdminNote(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setActiveReq(null)}>Cancel</Button>
            <Button type="submit" loading={saving}>Update Request</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
