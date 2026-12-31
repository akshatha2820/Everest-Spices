import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, RefreshCw } from 'lucide-react';
import { ORDER_STATUSES } from '../config/navigation';
import { supabase, getErrorMessage } from '../lib/supabase';
import { formatDateTime, formatINR } from '../lib/formatters';
import { PageHeader } from '../layouts/PageHeader';
import { DataTable } from '../components/ui/DataTable';
import { Button } from '../components/ui/Button';
import { Badge, statusToTone } from '../components/ui/Badge';

export function OrdersPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [page, setPage] = useState(1);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!supabase) return;
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from('orders')
        .select('*, profiles!orders_customer_id_fkey(email, full_name, phone), order_items(id, product_title_snapshot, variant_description_snapshot, sku_snapshot, quantity)')
        .order('placed_at', { ascending: false });
      if (err) throw err;
      setRows(data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!supabase) return undefined;
    const channel = supabase
      .channel('admin-orders-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          loadData({ silent: true });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (paymentFilter !== 'all' && o.payment_status !== paymentFilter) return false;
      if (!q) return true;
      return (
        o.order_number.toLowerCase().includes(q) ||
        (o.profiles?.email || '').toLowerCase().includes(q) ||
        (o.profiles?.full_name || '').toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter, paymentFilter]);

  const pageSize = 10;
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const columns = [
    {
      key: 'order_number',
      label: 'Order',
      render: (r) => (
        <div>
          <Link to={`/admin/orders/${r.id}`} className="font-semibold text-textPrimary hover:text-accent">
            {r.order_number}
          </Link>
          <p className="text-xs text-textMuted">{formatDateTime(r.placed_at)}</p>
        </div>
      ),
    },
    {
      key: 'customer',
      label: 'Customer',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium text-textPrimary">{r.profiles?.full_name || 'Customer'}</p>
          <p className="text-textMuted">{r.profiles?.email || '—'}</p>
          {r.profiles?.phone && <p className="text-textMuted">{r.profiles.phone}</p>}
        </div>
      ),
    },
    {
      key: 'items',
      label: 'Items & Weights',
      render: (r) => {
        const items = r.order_items || [];
        if (!items.length) return <span className="text-xs text-textMuted">—</span>;
        return (
          <div className="max-w-[240px] space-y-0.5 text-xs">
            {items.slice(0, 2).map((it) => (
              <p key={it.id} className="truncate text-textPrimary">
                {it.quantity}× {it.product_title_snapshot}{' '}
                <span className="text-textMuted">({it.variant_description_snapshot || it.sku_snapshot || 'Std'})</span>
              </p>
            ))}
            {items.length > 2 && <p className="text-[11px] text-textMuted">+{items.length - 2} more</p>}
          </div>
        );
      },
    },
    {
      key: 'grand_total',
      label: 'Grand Total',
      render: (r) => <span className="font-semibold tabular-nums text-textPrimary">{formatINR(r.grand_total)}</span>,
    },
    {
      key: 'payment_method',
      label: 'Method',
      render: (r) => <Badge tone="neutral">{(r.payment_method || 'razorpay').toUpperCase()}</Badge>,
    },
    {
      key: 'status',
      label: 'Order Status',
      render: (r) => <Badge tone={statusToTone(r.status)}>{r.status}</Badge>,
    },
    {
      key: 'payment_status',
      label: 'Payment Status',
      render: (r) => <Badge tone={statusToTone(r.payment_status)}>{r.payment_status}</Badge>,
    },
    {
      key: 'actions',
      label: 'Inspect',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (r) => (
        <Link to={`/admin/orders/${r.id}`}>
          <Button variant="ghost" size="sm" aria-label={`Inspect ${r.order_number}`}>
            <Eye className="h-4 w-4" />
          </Button>
        </Link>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Orders Management"
        subtitle="Inspect live Supabase customer orders, item weights, Razorpay/COD payment states, tax breakups, and status history."
        breadcrumbs={[{ label: 'Sales Operations' }, { label: 'Orders' }]}
        actions={
          <Button variant="secondary" size="sm" onClick={() => loadData({ silent: true })} loading={refreshing}>
            <RefreshCw className="h-4 w-4" /> Refresh Orders
          </Button>
        }
      />

      <DataTable
        columns={columns}
        rows={paged}
        loading={loading}
        error={error}
        onRetry={loadData}
        searchValue={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Search order number or customer..."
        page={page}
        pageSize={pageSize}
        totalCount={filtered.length}
        onPageChange={setPage}
        hasActiveFilters={Boolean(search) || statusFilter !== 'all' || paymentFilter !== 'all'}
        onResetFilters={() => {
          setSearch('');
          setStatusFilter('all');
          setPaymentFilter('all');
          setPage(1);
        }}
        filters={
          <>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by order status"
              className="h-9 rounded-lg border border-border bg-surface2 px-3 text-sm text-textPrimary"
            >
              <option value="all">All Order Statuses</option>
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={paymentFilter}
              onChange={(e) => {
                setPaymentFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by payment status"
              className="h-9 rounded-lg border border-border bg-surface2 px-3 text-sm text-textPrimary"
            >
              <option value="all">All Payment Statuses</option>
              <option value="pending">pending</option>
              <option value="authorized">authorized</option>
              <option value="paid">paid</option>
              <option value="partially_refunded">partially_refunded</option>
              <option value="failed">failed</option>
              <option value="refunded">refunded</option>
            </select>
          </>
        }
        emptyTitle="No orders yet"
        emptyDescription="Customer checkout and order placement belong to Phase 3. Real orders will appear here."
      />
    </div>
  );
}
