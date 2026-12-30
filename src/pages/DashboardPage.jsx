import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  IndianRupee,
  Package,
  ShoppingCart,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import { env } from '../config/env';
import { supabase, getErrorMessage } from '../lib/supabase';
import { buildDailySalesSeries, buildOrderBreakdown } from '../lib/analytics';
import { formatDate, formatDateTime, formatINR } from '../lib/formatters';
import { PageHeader } from '../layouts/PageHeader';
import { Card, MetricCard } from '../components/ui/Card';
import { Badge, statusToTone } from '../components/ui/Badge';
import { AreaLineChart, DonutChart, HorizontalBarChart } from '../components/ui/Charts';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/ui/StateViews';
import { Button } from '../components/ui/Button';

export function DashboardPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({
    totalProducts: 0,
    activeProducts: 0,
    customers: 0,
    totalOrders: 0,
    todayOrders: 0,
    pendingOrders: 0,
    deliveredOrders: 0,
    cancelledOrders: 0,
    totalSales: 0,
    monthlyRevenue: 0,
    lowStockCount: 0,
    expiringCount: 0,
    expiredCount: 0,
    bestSellingProducts: [],
    expiringBatches: [],
    recentOrders: [],
    recentLogs: [],
    salesTrend14d: [],
    orderStatusBreakdown: [],
  });

  const loadDashboard = useCallback(async () => {
    if (!supabase || !env.isConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const monthStartIso = `${todayIso.slice(0, 7)}-01T00:00:00.000Z`;
      const soonDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

      const [
        productsRes,
        customersRes,
        ordersRes,
        orderItemsRes,
        balancesRes,
        batchesRes,
        recentOrdersRes,
        recentLogsRes,
      ] = await Promise.all([
        supabase.from('products').select('id, status, is_archived'),
        supabase
          .from('user_roles')
          .select('id, roles!inner(code)', { count: 'exact', head: true })
          .eq('roles.code', 'customer'),
        supabase.from('orders').select('id, status, payment_status, grand_total, placed_at'),
        supabase.from('order_items').select('product_id, product_title_snapshot, quantity, line_total'),
        supabase.from('inventory_balances').select('quantity_on_hand, low_stock_threshold'),
        supabase
          .from('inventory_batches')
          .select('id, batch_number, expiry_date, quantity_on_hand, status, product_variants(sku, variant_name, products(title))')
          .gt('quantity_on_hand', 0)
          .order('expiry_date', { ascending: true })
          .then((r) => (r.error ? { data: [] } : r)),
        supabase
          .from('orders')
          .select('id, order_number, status, payment_status, grand_total, placed_at')
          .order('placed_at', { ascending: false })
          .limit(5),
        supabase
          .from('audit_logs')
          .select('id, actor_email, actor_role, action, entity_type, created_at')
          .order('created_at', { ascending: false })
          .limit(6),
      ]);

      const firstErr = [productsRes.error, ordersRes.error, balancesRes.error].find(Boolean);
      if (firstErr) throw firstErr;

      const productRows = (productsRes.data || []).filter((p) => !p.is_archived);
      const orderRows = ordersRes.data || [];

      let todayOrders = 0;
      let pendingOrders = 0;
      let deliveredOrders = 0;
      let cancelledOrders = 0;
      let totalSales = 0;
      let monthlyRevenue = 0;

      for (const ord of orderRows) {
        const amt = Number(ord.grand_total || 0);
        const placedDay = String(ord.placed_at || '').slice(0, 10);
        if (placedDay === todayIso) todayOrders += 1;
        if (ord.status === 'pending' || ord.status === 'confirmed' || ord.status === 'processing') {
          pendingOrders += 1;
        }
        if (ord.status === 'delivered') deliveredOrders += 1;
        if (ord.status === 'cancelled') cancelledOrders += 1;

        if (ord.status !== 'cancelled' && ord.payment_status === 'paid') {
          totalSales += amt;
          if (String(ord.placed_at || '') >= monthStartIso) {
            monthlyRevenue += amt;
          }
        }
      }

      const lowStockCount = (balancesRes.data || []).filter(
        (b) => Number(b.quantity_on_hand) <= Number(b.low_stock_threshold)
      ).length;

      const batchRows = batchesRes.data || [];
      const expiredBatches = batchRows.filter((b) => String(b.expiry_date) <= todayIso);
      const expiringSoonBatches = batchRows.filter(
        (b) => String(b.expiry_date) > todayIso && String(b.expiry_date) <= soonDate
      );

      // Aggregate best-selling products strictly from real order_items
      const salesMap = new Map();
      for (const it of orderItemsRes.data || []) {
        const key = it.product_id || it.product_title_snapshot;
        const curr = salesMap.get(key) || {
          title: it.product_title_snapshot || 'Spice Product',
          unitsSold: 0,
          revenue: 0,
        };
        curr.unitsSold += Number(it.quantity || 0);
        curr.revenue += Number(it.line_total || 0);
        salesMap.set(key, curr);
      }
      const bestSellingProducts = Array.from(salesMap.values())
        .sort((a, b) => b.unitsSold - a.unitsSold)
        .slice(0, 5);

      setStats({
        totalProducts: productRows.length,
        activeProducts: productRows.filter((p) => p.status === 'active').length,
        customers: customersRes.count || 0,
        totalOrders: orderRows.length,
        todayOrders,
        pendingOrders,
        deliveredOrders,
        cancelledOrders,
        totalSales,
        monthlyRevenue,
        lowStockCount,
        expiringCount: expiringSoonBatches.length,
        expiredCount: expiredBatches.length,
        bestSellingProducts,
        expiringBatches: [...expiredBatches, ...expiringSoonBatches].slice(0, 5),
        recentOrders: recentOrdersRes.data || [],
        recentLogs: recentLogsRes.data || [],
        salesTrend14d: buildDailySalesSeries(orderRows, { days: 14 }),
        orderStatusBreakdown: buildOrderBreakdown(orderRows, 'status'),
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  return (
    <div>
      <PageHeader
        title="Admin Dashboard Overview"
        subtitle="Live operational KPIs calculated strictly from PostgreSQL orders, inventory batches, and customer records."
        actions={
          <div className="flex gap-2">
            <Link to="/admin/batches">
              <Button variant="secondary" size="sm">Manage Batches</Button>
            </Link>
            <Link to="/admin/products/new">
              <Button size="sm">Add Product</Button>
            </Link>
          </div>
        }
      />

      {!env.isConfigured && (
        <div className="mb-6 rounded-xl border border-warning/40 bg-warning/10 p-4 text-xs text-textPrimary">
          Supabase credentials are not configured in <code>.env.local</code>. Connect Supabase to load live database statistics (zero static demo KPIs are shown).
        </div>
      )}

      {error && (
        <div className="mb-6">
          <ErrorBanner message={error} onRetry={loadDashboard} />
        </div>
      )}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Total Verified Sales"
              value={formatINR(stats.totalSales)}
              hint="Paid non-cancelled orders"
              icon={IndianRupee}
              tone="success"
            />
            <MetricCard
              label="Monthly Revenue"
              value={formatINR(stats.monthlyRevenue)}
              hint="Current calendar month (paid)"
              icon={TrendingUp}
              tone="accent"
            />
            <MetricCard
              label="Today's Orders"
              value={stats.todayOrders}
              hint={`${stats.totalOrders} total orders`}
              icon={ShoppingCart}
            />
            <MetricCard
              label="Total Customers"
              value={stats.customers}
              hint="Registered shopper accounts"
              icon={Users}
            />
            <MetricCard
              label="Pending / Active Orders"
              value={stats.pendingOrders}
              hint="Pending, confirmed & processing"
              icon={Clock}
              tone={stats.pendingOrders > 0 ? 'warning' : 'neutral'}
            />
            <MetricCard
              label="Delivered Orders"
              value={stats.deliveredOrders}
              hint="Completed deliveries"
              icon={CheckCircle2}
              tone="success"
            />
            <MetricCard
              label="Cancelled Orders"
              value={stats.cancelledOrders}
              hint="Stock released to batches"
              icon={XCircle}
              tone={stats.cancelledOrders > 0 ? 'danger' : 'neutral'}
            />
            <MetricCard
              label="Low-Stock & Expiry Alerts"
              value={`${stats.lowStockCount} / ${stats.expiringCount + stats.expiredCount}`}
              hint={`${stats.expiredCount} expired · ${stats.expiringCount} expiring ≤30d`}
              icon={AlertTriangle}
              tone={stats.expiredCount > 0 ? 'danger' : stats.lowStockCount > 0 ? 'warning' : 'success'}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <Card
                title="14-Day Revenue Trend"
                subtitle="Daily paid revenue & order activity"
                action={
                  <Link to="/admin/reports" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
                    Full Analytics <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                }
              >
                <AreaLineChart data={stats.salesTrend14d} />
              </Card>
            </div>
            <div className="lg:col-span-5">
              <Card title="Order Status Mix" subtitle="Live breakdown of placed orders">
                <DonutChart
                  segments={stats.orderStatusBreakdown}
                  centerLabel="Orders"
                  size={156}
                  emptyText="Order breakdown appears as orders are placed."
                />
              </Card>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card
              title="Best-Selling Products"
              subtitle="Ranked by actual order_items units sold"
              action={
                <Link to="/admin/reports" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
                  Full Analytics <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {stats.bestSellingProducts.length === 0 ? (
                <EmptyState title="No sales recorded yet" description="Best sellers populate automatically from placed orders." />
              ) : (
                <HorizontalBarChart
                  items={stats.bestSellingProducts.map((p, idx) => ({
                    key: p.title,
                    label: `${idx + 1}. ${p.title}`,
                    value: p.revenue,
                    units: p.unitsSold,
                    tone: idx === 0 ? 'accent' : idx < 3 ? 'warning' : 'success',
                  }))}
                  formatValue={(v) => formatINR(v)}
                  subLabel={(it) => `${it.units} units`}
                />
              )}
            </Card>

            <Card
              title="Expiring & Expired Batches"
              subtitle="FEFO priority & expiry compliance"
              action={
                <Link to="/admin/expiry" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
                  Expiry Console <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {stats.expiringBatches.length === 0 ? (
                <EmptyState
                  icon={CalendarClock}
                  title="All batches healthy"
                  description="No expired or ≤30-day expiring batches detected."
                />
              ) : (
                <ul className="divide-y divide-border">
                  {stats.expiringBatches.map((b) => {
                    const isExpired = b.expiry_date <= new Date().toISOString().slice(0, 10);
                    return (
                      <li key={b.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <p className="font-semibold text-textPrimary">
                            {b.product_variants?.products?.title || 'Variant'} ({b.batch_number})
                          </p>
                          <p className="text-[11px] text-textMuted">
                            Qty: {b.quantity_on_hand} · Exp: {formatDate(b.expiry_date)}
                          </p>
                        </div>
                        <Badge tone={isExpired ? 'danger' : 'warning'}>
                          {isExpired ? 'Expired' : 'Expiring'}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card
              title="Recent Orders"
              action={
                <Link to="/admin/orders" className="text-xs font-semibold text-accent hover:underline">
                  View All
                </Link>
              }
            >
              {stats.recentOrders.length === 0 ? (
                <EmptyState icon={Package} title="No recent orders" description="New customer orders appear here." />
              ) : (
                <ul className="divide-y divide-border">
                  {stats.recentOrders.map((o) => (
                    <li key={o.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <Link to={`/admin/orders/${o.id}`} className="font-mono font-bold text-accent hover:underline">
                          {o.order_number}
                        </Link>
                        <p className="text-[11px] text-textMuted">{formatDateTime(o.placed_at)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={statusToTone(o.status)}>{o.status}</Badge>
                        <span className="font-semibold tabular-nums">{formatINR(o.grand_total)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
