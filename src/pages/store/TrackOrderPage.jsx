import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PackageSearch, Search } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getErrorMessage, supabase } from '../../lib/supabase';
import { fetchOrderShipments } from '../../lib/delivery';
import { env } from '../../config/env';
import { formatDateTime, formatINR } from '../../lib/formatters';
import { ShipmentTrackingView } from '../../components/delivery/ShipmentTrackingView';
import { Badge, statusToTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/FormFields';

export function TrackOrderPage() {
  const { user } = useAuth();
  const [orderNumber, setOrderNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [order, setOrder] = useState(null);
  const [shipments, setShipments] = useState([]);
  const [error, setError] = useState(null);

  const handleTrack = async (e) => {
    e.preventDefault();
    const num = orderNumber.trim().toUpperCase();
    if (!num) return;
    setLoading(true);
    setError(null);
    setOrder(null);
    setShipments([]);
    try {
      if (!supabase || !env.isConfigured) {
        throw new Error('Connect Supabase in .env.local to look up live orders.');
      }
      if (!user) {
        throw new Error('Please sign in to securely track your order.');
      }
      const { data, error: err } = await supabase
        .from('orders')
        .select('*')
        .eq('order_number', num)
        .eq('customer_id', user.id)
        .maybeSingle();
      if (err) throw err;
      if (!data) throw new Error(`No order found matching ${num} on your account.`);
      setOrder(data);
      const ships = await fetchOrderShipments(data.id).catch(() => []);
      setShipments(ships);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[900px] space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-[#DFC092] bg-[#FFF8EC] p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <PackageSearch className="h-7 w-7 text-[#E51B23]" />
          <div>
            <h1 className="font-display text-2xl font-bold text-[#351006]">Track Your Spice Order</h1>
            <p className="text-xs text-[#7C4A2B]">Enter your order number (e.g. EVR-20261230-XXXXXX) to inspect live shipment milestones.</p>
          </div>
        </div>

        <form onSubmit={handleTrack} className="mt-5 flex flex-wrap gap-3">
          <div className="flex-1 min-w-[220px]">
            <Input
              id="track-order-num"
              placeholder="Enter Order Number"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
            />
          </div>
          <Button type="submit" loading={loading}>
            <span className="inline-flex items-center gap-1.5">
              <Search className="h-4 w-4" /> Track Order
            </span>
          </Button>
        </form>

        {!user && (
          <p className="mt-3 text-xs text-[#7C4A2B]">
            Sign in first via <Link to="/login" className="font-semibold text-[#E51B23] underline">Customer Login</Link> to view private order tracking.
          </p>
        )}

        {error && <p className="mt-3 text-xs font-medium text-[#E51B23]">{error}</p>}
      </div>

      {order && (
        <div className="space-y-4 rounded-2xl border border-[#DFC092] bg-[#FFF8EC] p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFC092] pb-4">
            <div>
              <p className="font-mono text-sm font-bold text-[#E51B23]">{order.order_number}</p>
              <p className="text-xs text-[#7C4A2B]">Placed {formatDateTime(order.placed_at)}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={statusToTone(order.status)}>{order.status}</Badge>
              <span className="font-bold text-[#351006] tabular-nums">{formatINR(order.grand_total)}</span>
            </div>
          </div>

          {shipments.length === 0 ? (
            <p className="text-xs text-[#7C4A2B]">
              Shipment record is not yet created. Current status: <strong>{order.status}</strong>.
            </p>
          ) : (
            shipments.map((s) => (
              <div key={s.id} className="rounded-xl border border-[#DFC092] bg-[#F9E6C5]/40 p-4">
                <ShipmentTrackingView shipment={s} events={s.shipment_events || []} />
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
