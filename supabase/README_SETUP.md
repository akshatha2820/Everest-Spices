# Supabase & Razorpay Test Mode Setup Guide

## 1. Supabase Project & Database Migrations
1. Create a new Supabase project (or open your existing Supabase SQL Editor).
2. Execute the migration files in `supabase/migrations/` in **this exact order**:
   1. `database_setup.sql`
   2. `database_phase2_migration.sql`
   3. `database_phase3_migration.sql`
   4. `database_phase4_delivery_migration.sql`
   5. `database_phase5_payments_gst_invoices.sql`
   6. `database_phase6_everest_grocery_batches.sql` *(adds batch-wise FEFO, expiry blocking, purchase orders, returns, recipes)*
   7. `database_phase7_unify_admin_role.sql` *(unifies admin role permissions)*
   8. `database_phase8_everest_pack_variants_returns.sql` *(adds 50g/100g variants, return-evidence bucket & statuses)*
   9. `database_phase9_fix_cod.sql` *(adds COD switching RPC & default COD configuration)*
   10. `database_phase10_security_and_fixes.sql` *(hardens SECURITY DEFINER RPC execute grants & global Pan-India shipping slabs)*
   11. `database_phase11_india_pincodes.sql` *(optional bulk SQL seed for all 19,586 Indian pincodes with COD & distance ETAs; can also be imported via Admin Shipping CSV)*
   12. `database_everest_seed.sql` *(seeds the 7 Everest categories, spice products, HSN/GST presets, sample pincodes & recipes)*
3. Create your first Super Admin account in **Authentication -> Users -> Add User**, then promote it via SQL Editor:
   ```sql
   INSERT INTO public.user_roles (user_id, role_id, is_active)
   SELECT p.id, r.id, true
   FROM public.profiles p CROSS JOIN public.roles r
   WHERE p.email = '<YOUR_SUPER_ADMIN_EMAIL>' AND r.code = 'super_admin'
   ON CONFLICT (user_id) DO UPDATE SET role_id = EXCLUDED.role_id, is_active = true;
   ```

## 2. Frontend Environment Variables (`.env.local`)
Copy `.env.example` to `.env.local` and set:
```env
VITE_APP_URL=http://localhost:5173
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<your-supabase-anon-or-publishable-key>
```
> **Security Rule:** Never place `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, or `RAZORPAY_WEBHOOK_SECRET` inside `.env.local` or any `VITE_*` variable.

## 3. Supabase Edge Functions & Razorpay Test Mode Secrets
1. Install/login to Supabase CLI: `npx supabase login` and link your project: `npx supabase link --project-ref <your-project-ref>`
2. Set server-side secrets (Test Mode only):
   ```bash
   npx supabase secrets set \
     RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxx \
     RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxxxx \
     RAZORPAY_WEBHOOK_SECRET=xxxxxxxxxxxxxxxxxxxxxx \
     ALLOWED_ORIGIN=http://localhost:5173
   ```
3. Deploy all payment Edge Functions:
   ```bash
   npx supabase functions deploy checkout-create-order
   npx supabase functions deploy razorpay-verify-payment
   npx supabase functions deploy razorpay-webhook --no-verify-jwt
   npx supabase functions deploy razorpay-refund
   npx supabase functions deploy payment-reconcile
   ```
4. In **Razorpay Dashboard (Test Mode) -> Webhooks**, add:
   - URL: `https://<your-project-ref>.supabase.co/functions/v1/razorpay-webhook`
   - Secret: matching `RAZORPAY_WEBHOOK_SECRET`
   - Events: `payment.captured`, `payment.failed`, `refund.processed`, `qr_code.credited`
5. In **Admin -> Website Settings** inside the app, enter your public `RAZORPAY_KEY_ID` (`rzp_test_...`), keep mode set to `test`, and configure your legal business name, GSTIN, and state (for CGST/SGST vs IGST).
