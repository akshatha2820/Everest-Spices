import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Lock, ShoppingBag, UserPlus } from 'lucide-react';
import { env } from '../../config/env';
import { formatINR } from '../../lib/formatters';
import { isValidEmail } from '../../lib/validators';
import { useAuth } from '../../hooks/useAuth';
import { useCart } from '../../hooks/useCart';
import { ForgotPasswordForm } from '../../components/auth/ForgotPasswordForm';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/FormFields';
import { EverestLogo } from '../../components/ui/EverestLogo';

function PendingCartNotice({ pendingCartAction }) {
  if (!pendingCartAction) return null;
  return (
    <div className="mt-4 flex items-center gap-3 rounded-xl border border-borderStrong bg-surface2 p-3 text-xs text-textPrimary">
      {pendingCartAction.productImage && (
        <img
          src={pendingCartAction.productImage}
          alt={pendingCartAction.productTitle}
          className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="font-bold text-textSecondary">Sign in required to add to cart</p>
        <p className="truncate font-medium">
          {pendingCartAction.productTitle}
          {pendingCartAction.weightLabel ? ` · ${pendingCartAction.weightLabel}` : ''} · Qty{' '}
          {pendingCartAction.quantity}
        </p>
      </div>
    </div>
  );
}

function PendingCartConfirmationCard({ pendingCartAction, onComplete, onDismiss }) {
  const navigate = useNavigate();
  const [completing, setCompleting] = useState(false);

  const handleConfirm = async () => {
    setCompleting(true);
    const res = await onComplete();
    setCompleting(false);
    if (res?.ok) {
      navigate(res.goToCheckout ? '/checkout' : '/cart', { replace: true });
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-14">
      <div className="rounded-2xl border border-border bg-surface1 p-6 shadow-xl sm:p-8">
        <div className="flex items-center gap-2 text-success">
          <CheckCircle2 className="h-5 w-5" />
          <span className="text-xs font-bold uppercase tracking-wider">Signed In</span>
        </div>
        <h1 className="mt-2 font-display text-2xl font-bold text-textPrimary">
          Complete Your Add to Cart
        </h1>
        <p className="mt-1 text-xs text-textSecondary">
          Your selected spice pack was preserved. Confirm below to add it to your cart.
        </p>

        <div className="mt-5 flex items-center gap-3.5 rounded-xl border border-border bg-surface2 p-3.5 text-textPrimary">
          {pendingCartAction.productImage && (
            <img
              src={pendingCartAction.productImage}
              alt={pendingCartAction.productTitle}
              className="h-16 w-16 shrink-0 rounded-lg border border-border object-cover"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{pendingCartAction.productTitle}</p>
            <p className="mt-0.5 text-xs text-textSecondary">
              Pack: <strong>{pendingCartAction.weightLabel || 'Standard'}</strong> · Qty:{' '}
              <strong>{pendingCartAction.quantity}</strong>
            </p>
            {pendingCartAction.unitPrice != null && (
              <p className="mt-0.5 text-xs font-bold text-warning tabular-nums">
                {formatINR(Number(pendingCartAction.unitPrice) * Number(pendingCartAction.quantity || 1))}
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 space-y-2.5">
          <Button type="button" size="lg" loading={completing} onClick={handleConfirm} className="w-full">
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="h-4 w-4" />
              {pendingCartAction.goToCheckout ? 'Add to Cart & Checkout' : 'Add to Cart Now'}
            </span>
          </Button>
          {pendingCartAction.productSlug && (
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => navigate(`/product/${pendingCartAction.productSlug}`)}
            >
              Return to Product Page
            </Button>
          )}
          <button
            type="button"
            onClick={() => {
              onDismiss();
              navigate('/shop', { replace: true });
            }}
            className="block w-full py-1 text-center text-xs font-medium text-textMuted hover:text-textPrimary"
          >
            Cancel and continue browsing
          </button>
        </div>
      </div>
    </div>
  );
}

export function CustomerLoginPage() {
  const {
    user,
    loading,
    isAuthorizedStaff,
    isStaffTier,
    isAuthorizedAdmin,
    signIn,
    resendVerificationEmail,
  } = useAuth();
  const {
    pendingCartAction,
    completePendingCartAction,
    clearPendingCartAction,
  } = useCart();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  if (!loading && user) {
    if (pendingCartAction) {
      return (
        <PendingCartConfirmationCard
          pendingCartAction={pendingCartAction}
          onComplete={completePendingCartAction}
          onDismiss={clearPendingCartAction}
        />
      );
    }
    if (isStaffTier && isAuthorizedStaff) {
      return <Navigate to="/staff" replace />;
    }
    if (isAuthorizedAdmin && !location.state?.from?.pathname) {
      return <Navigate to="/admin" replace />;
    }
    const fromLoc = location.state?.from;
    const dest = fromLoc?.pathname
      ? `${fromLoc.pathname}${fromLoc.search || ''}${fromLoc.hash || ''}`
      : '/account';
    return <Navigate to={dest} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Enter both email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setError(err.message || 'Invalid login credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-14">
      <div className="rounded-2xl border border-border bg-surface1 p-6 shadow-xl sm:p-8">
        <EverestLogo subtitle="Customer Account" />
        <h1 className="mt-5 font-display text-2xl font-bold text-textPrimary">Customer Sign In</h1>
        <p className="mt-1 text-xs text-textSecondary">
          Log in to add spices to your cart, manage addresses, and track orders.
        </p>

        <PendingCartNotice pendingCartAction={pendingCartAction} />

        {error && (
          <div
            role="alert"
            className="mt-4 space-y-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-danger"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            {error.toLowerCase().includes('confirm') && email.trim() && (
              <button
                type="button"
                disabled={resending}
                onClick={async () => {
                  setResending(true);
                  setInfoMsg('');
                  try {
                    await resendVerificationEmail(email.trim());
                    setInfoMsg('Verification email resent! Please check your inbox.');
                    setError('');
                  } catch (e) {
                    setError(e.message || 'Could not resend verification email.');
                  } finally {
                    setResending(false);
                  }
                }}
                className="font-semibold underline hover:text-textPrimary disabled:opacity-50"
              >
                {resending ? 'Sending...' : 'Resend Verification Email →'}
              </button>
            )}
          </div>
        )}

        {infoMsg && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-success/40 bg-success/10 p-3 text-xs text-success">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <Input
            id="cust-login-email"
            type="email"
            label="Email Address"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={!env.isConfigured || submitting}
          />
          <Input
            id="cust-login-password"
            type="password"
            label="Password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={!env.isConfigured || submitting}
          />
          <div className="flex justify-end">
            <Link
              to="/forgot-password"
              state={{ email: email.trim() }}
              className="text-xs font-semibold text-accent hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <Button type="submit" loading={submitting} disabled={!env.isConfigured} className="w-full">
            <span className="inline-flex items-center gap-2">
              <Lock className="h-4 w-4" /> Sign In
            </span>
          </Button>
        </form>

        <div className="mt-5 border-t border-border pt-4 text-center">
          <p className="text-xs text-textSecondary">New customer to Everest Spice Store?</p>
          <Link to="/register" className="mt-2 block">
            <Button type="button" variant="secondary" className="w-full">
              <span className="inline-flex items-center gap-2">
                <UserPlus className="h-4 w-4" /> Create New Account
              </span>
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

export function CustomerRegisterPage() {
  const { user, loading, signUp, resendVerificationEmail } = useAuth();
  const {
    pendingCartAction,
    completePendingCartAction,
    clearPendingCartAction,
  } = useCart();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  if (!loading && user) {
    if (pendingCartAction) {
      return (
        <PendingCartConfirmationCard
          pendingCartAction={pendingCartAction}
          onComplete={completePendingCartAction}
          onDismiss={clearPendingCartAction}
        />
      );
    }
    return <Navigate to="/account" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!fullName.trim()) {
      setError('Full name is required.');
      return;
    }
    if (!isValidEmail(email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await signUp({ email: email.trim(), password, fullName });
      if (data?.session) {
        setSuccessMsg('Account created and signed in!');
      } else {
        setSuccessMsg(
          'Registration successful! Please check your email inbox to verify your account before signing in.'
        );
      }
    } catch (err) {
      setError(err.message || 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-14">
      <div className="rounded-2xl border border-border bg-surface1 p-6 shadow-xl sm:p-8">
        <EverestLogo subtitle="Customer Account" />
        <h1 className="mt-5 font-display text-2xl font-bold text-textPrimary">Create Account</h1>
        <p className="mt-1 text-xs text-textSecondary">
          Create your customer account to add spices to cart, save addresses, and track orders.
        </p>

        <PendingCartNotice pendingCartAction={pendingCartAction} />

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="mt-4 space-y-2 rounded-xl border border-success/40 bg-success/10 p-3 text-xs text-success">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
            {email.trim() && (
              <button
                type="button"
                disabled={resending}
                onClick={async () => {
                  setResending(true);
                  try {
                    await resendVerificationEmail(email.trim());
                    setSuccessMsg('Verification link resent! Check your inbox and spam folder.');
                  } catch (e) {
                    setError(e.message || 'Failed to resend verification email.');
                  } finally {
                    setResending(false);
                  }
                }}
                className="font-semibold underline hover:text-textPrimary disabled:opacity-50"
              >
                {resending ? 'Resending...' : 'Resend Verification Email'}
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <Input
            id="reg-name"
            label="Full Name"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            disabled={submitting}
          />
          <Input
            id="reg-email"
            type="email"
            label="Email Address"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={submitting}
          />
          <Input
            id="reg-pass"
            type="password"
            label="Password (min 8 chars)"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
          />
          <Input
            id="reg-confirm"
            type="password"
            label="Confirm Password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={submitting}
          />
          <Button type="submit" loading={submitting} disabled={!env.isConfigured} className="w-full">
            <span className="inline-flex items-center gap-2">
              <UserPlus className="h-4 w-4" /> Register
            </span>
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-textSecondary">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-accent hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (!loading && user) {
    return <Navigate to="/account" replace />;
  }

  const initialEmail =
    typeof location.state?.email === 'string' ? location.state.email : '';

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-14">
      <div className="rounded-2xl border border-border bg-surface1 p-6 shadow-xl sm:p-8">
        <EverestLogo subtitle="Account Recovery" />
        <h1 className="mt-5 font-display text-2xl font-bold text-textPrimary">Forgot Password</h1>
        <p className="mt-1 mb-5 text-xs text-textSecondary">
          Enter your registered email address and we&apos;ll send you a secure link to reset your password.
        </p>

        <ForgotPasswordForm
          initialEmail={initialEmail}
          emailInputId="cust-forgot-email"
          nextPath="/login"
          backTo="/login"
          backLabel="Back to Sign In"
        />
      </div>
    </div>
  );
}
