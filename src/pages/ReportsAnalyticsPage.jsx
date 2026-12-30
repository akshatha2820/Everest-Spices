import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { supabase, getErrorMessage } from '../lib/supabase';
import { formatDate, formatINR } from '../lib/formatters';
import { env } from '../config/env';
import { PageHeader } from '../layouts/PageHeader';
import { Card, MetricCard } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/ui/StateViews';

export function ReportsAnalyticsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [salesByDay, setSalesByDay] = useState([]);
  const [inventorySummary, setInventorySummary] = useState([]);
  const [expiryReport, setExpiryReport] = useState([]);
  const [totals, setTotals] = useState({ revenue: 0, orders: 0, avgOrderValue: 0, unitsOnHand: 0 });

  const loadReports = useCallback(async () => {
    if (!supabase || !env.isConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ordersRes, balRes, batchRes] = await Promise.all([
        supabase.from('orders').select('id, status, payment_status, grand_total, placed_at').order('placed_at', { ascending: false }),
        supabase.from('inventory_balances').select('quantity_on_hand, reserved_quantity, low_stock_threshold, product_variants(sku, variant_name, products(title))'),
        supabase.from('inventory_batches').select('batch_number, manufacturing_date, expiry_date, quantity_on_hand, status, product_variants(sku, variant_name, products(title))').order('expiry_date', { ascending: true }),
      ]);
      if (ordersRes.error) throw ordersRes.error;
      if (balRes.error) throw balRes.error;

      const paidOrders = (ordersRes.data || []).filter((o) => o.status !== 'cancelled' && o.payment_status === 'paid');
      const dayMap = new Map();
      let rev = 0;
      for (const o of paidOrders) {
        const d = String(o.placed_at || '').slice(0, 10);
        const cur = dayMap.get(d) || { date: d, count: 0, revenue: 0 };
        cur.count += 1;
        cur.revenue += Number(o.grand_total || 0);
        dayMap.set(d, cur);
        rev += Number(o.grand_total || 0);
      }

      const balRows = balRes.data || [];
      const units = balRows.reduce((s, b) => s + Number(b.quantity_on_hand || 0), 0);

      setSalesByDay(Array.from(dayMap.values()).slice(0, 14));
      setInventorySummary(balRows);
      setExpiryReport(batchRes.data || []);
      setTotals({
        revenue: rev,
        orders: paidOrders.length,
        avgOrderValue: paidOrders.length > 0 ? rev / paidOrders.length : 0,
        unitsOnHand: units,
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const downloadSalesCsv = () => {
    const rows = [['Date', 'Paid Orders', 'Revenue (INR)'], ...salesByDay.map((d) => [d.date, d.count, d.revenue.toFixed(2)])];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `everest-sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader
        title="Sales, Inventory & Expiry Analytics"
        subtitle="Real-time business intelligence derived strictly from verified database records."
        breadcrumbs={[{ label: 'Administration' }, { label: 'Analytics & Reports' }]}
        actions={
          <Button size="sm" variant="secondary" onClick={downloadSalesCsv}>
            <span className="inline-flex items-center gap-1.5">
              <Download className="h-4 w-4" /> Export Sales CSV
            </span>
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadReports} />}
      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Paid Revenue" value={formatINR(totals.revenue)} icon={BarChart3} tone="success" />
            <MetricCard label="Paid Orders" value={totals.orders} icon={BarChart3} />
            <MetricCard label="Average Order Value" value={formatINR(totals.avgOrderValue)} icon={BarChart3} />
            <MetricCard label="Total Units in Stock" value={totals.unitsOnHand} icon={BarChart3} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Daily Sales Analytics" subtitle="Grouped by order date (paid non-cancelled)">
              {salesByDay.length === 0 ? (
                <EmptyState title="No sales data yet" description="Sales metrics appear after paid orders are recorded." />
              ) : (
                <ul className="divide-y divide-border text-xs">
                  {salesByDay.map((d) => (
                    <li key={d.date} className="flex items-center justify-between py-2.5">
                      <span className="font-mono font-medium">{d.date}</span>
                      <span className="tabular-nums">
                        {d.count} orders · <strong>{formatINR(d.revenue)}</strong>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Expiry Risk Report" subtitle="Batch-level shelf-life tracking">
              {expiryReport.length === 0 ? (
                <EmptyState title="No batches recorded" description="Add inventory batches to monitor shelf-life risk." />
              ) : (
                <ul className="divide-y divide-border text-xs">
                  {expiryReport.slice(0, 10).map((b, i) => {
                    const isExpired = String(b.expiry_date) <= new Date().toISOString().slice(0, 10);
                    return (
                      <li key={i} className="flex items-center justify-between py-2.5">
                        <div>
                          <p className="font-semibold text-textPrimary">
                            {b.product_variants?.products?.title} ({b.batch_number})
                          </p>
                          <p className="text-[11px] text-textMuted">
                            Exp: {formatDate(b.expiry_date)} · Qty: {b.quantity_on_hand}
                          </p>
                        </div>
                        <Badge tone={isExpired ? 'danger' : 'success'}>
                          {isExpired ? 'Expired' : b.status}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>

          <Card title="Inventory Valuation & Stock Report">
            {inventorySummary.length === 0 ? (
              <EmptyState title="No inventory balances" description="Balances populate as variants and batches are created." />
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {inventorySummary.map((b, idx) => (
                  <div key={idx} className="flex items-center justify-between rounded-lg border border-border bg-surface2 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-textPrimary">{b.product_variants?.products?.title}</p>
                      <p className="text-[11px] text-textMuted">{b.product_variants?.variant_name} ({b.product_variants?.sku})</p>
                    </div>
                    <Badge tone={b.quantity_on_hand <= b.low_stock_threshold ? 'warning' : 'success'}>
                      {b.quantity_on_hand}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
