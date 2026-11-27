import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Lock,
  ShieldCheck,
  AlertCircle,
  ArrowLeft,
  Loader2,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import {
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  browserPopupRedirectResolver,
} from 'firebase/auth';
import { collection, getDocs, doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { syncAdminUserUid } from '../services/firestoreService';

interface AdminAuthModalProps {
  isOpen: boolean;
  onSuccess: (role?: 'SUPER_ADMIN' | 'BILLING_STAFF', email?: string) => void;
  onCancel: () => void;
  targetPortal?: 'admin' | 'billing';
  portalLabel?: string;
  title?: string;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  isOpen,
  onSuccess,
  onCancel,
  targetPortal = 'admin',
  portalLabel = 'RESTRICTED PORTAL',
  title = 'Admin Authentication',
}) => {
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  if (!isOpen) return null;

  const currentDomain = typeof window !== 'undefined' ? window.location.hostname : '';

  const handleCopyDomain = () => {
    if (typeof window !== 'undefined' && currentDomain) {
      navigator.clipboard.writeText(currentDomain);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2500);
    }
  };

  const verifyStaffAuthorization = async (
    emailToCheck: string
  ): Promise<{ authorized: boolean; role?: 'SUPER_ADMIN' | 'BILLING_STAFF'; message?: string }> => {
    const MASTER_ADMIN = 'afzalafu76@gmail.com';
    const cleanEmail = emailToCheck.toLowerCase().trim();

    let userRole: 'SUPER_ADMIN' | 'BILLING_STAFF' | null = null;
    if (cleanEmail === MASTER_ADMIN) {
      userRole = 'SUPER_ADMIN';
    } else {
      // 1. Direct document check by UID or email (permitted by firestore.rules for authenticated user)
      if (auth.currentUser) {
        try {
          const directSnap = await getDoc(doc(db, 'admins', auth.currentUser.uid));
          if (directSnap.exists()) {
            const data = directSnap.data();
            if (data && data.active !== false) {
              const role = data.role;
              userRole = role === 'BILLING_STAFF' || role === 'CASHIER' ? 'BILLING_STAFF' : 'SUPER_ADMIN';
            }
          }
        } catch (directErr) {
          console.warn('Direct admin UID check notice:', directErr);
        }
      }

      // 1b. Direct document check by email
      if (!userRole) {
        try {
          const emailSnap = await getDoc(doc(db, 'admins', cleanEmail));
          if (emailSnap.exists()) {
            const data = emailSnap.data();
            if (data && data.active !== false) {
              const role = data.role;
              userRole = role === 'BILLING_STAFF' || role === 'CASHIER' ? 'BILLING_STAFF' : 'SUPER_ADMIN';
            }
          }
        } catch (emailErr) {
          console.warn('Direct admin email check notice:', emailErr);
        }
      }

      // 2. Collection scan fallback (works if caller has elevated permission)
      if (!userRole) {
        try {
          const adminsSnapshot = await getDocs(collection(db, 'admins'));
          if (!adminsSnapshot.empty) {
            const match = adminsSnapshot.docs.find((d) => {
              const data = d.data();
              return (data.email || '').toLowerCase().trim() === cleanEmail && data.active !== false;
            });
            if (match) {
              const role = match.data().role;
              userRole = role === 'BILLING_STAFF' || role === 'CASHIER' ? 'BILLING_STAFF' : 'SUPER_ADMIN';
            }
          }
        } catch (err) {
          console.warn('Admin check warning:', err);
        }
      }
    }

    if (!userRole) {
      return {
        authorized: false,
        message: `Google Account "${cleanEmail}" is not authorized. Please sign in with an authorized administrator account or have an admin add your email.`,
      };
    }

    // Role Enforcement: Billing staff can only access /billing page, not Admin page
    if (targetPortal === 'admin' && userRole === 'BILLING_STAFF') {
      return {
        authorized: false,
        role: 'BILLING_STAFF',
        message: `Access Denied: Account "${cleanEmail}" is assigned to Store Billing and cannot access the Admin Management page. Please use the /billing terminal.`,
      };
    }

    return { authorized: true, role: userRole };
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setUnauthorizedDomain(null);
    setGoogleLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      // Pass browserPopupRedirectResolver explicitly to prevent auth/argument-error
      const result = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      const signedInEmail = (result.user.email || '').toLowerCase().trim();

      if (result.user.emailVerified === false || !signedInEmail) {
        await signOut(auth);
        setErrorMessage('Google account email must be verified to access staff portals.');
        return;
      }

      const check = await verifyStaffAuthorization(signedInEmail);
      if (!check.authorized) {
        await signOut(auth);
        setErrorMessage(check.message || 'Access restricted.');
        return;
      }

      // Synchronize UID & email records to guarantee immediate Firestore rules recognition
      try {
        await syncAdminUserUid(result.user.uid, signedInEmail);
      } catch (syncErr) {
        console.warn('Admin UID sync notice:', syncErr);
      }

      if (typeof window !== 'undefined') {
        sessionStorage.setItem('ox_admin_session', 'active');
        sessionStorage.setItem('ox_admin_email', signedInEmail);
      }
      onSuccess(check.role, signedInEmail);
    } catch (err: any) {
      console.error('Google Sign-in error:', err);
      const code = err.code || '';
      if (code === 'auth/unauthorized-domain') {
        setUnauthorizedDomain(currentDomain);
        setErrorMessage(
          'Firebase Authentication requires this domain to be authorized in your Firebase Console.'
        );
      } else if (code === 'auth/popup-blocked') {
        setErrorMessage('Google Sign-In popup was blocked by your browser. Please allow popups for this site and try again.');
      } else if (code !== 'auth/popup-closed-by-user') {
        setErrorMessage(err.message || 'Google sign-in could not be completed.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Dark Ambient Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onCancel}
        className="fixed inset-0 bg-neutral-950/90 backdrop-blur-md"
      />

      {/* Auth Card */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16 }}
        transition={{ type: 'spring', damping: 25, stiffness: 300 }}
        className="relative w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl p-6 sm:p-8 text-white z-10 overflow-hidden"
      >
        {/* Decorative Top Gold Glow */}
        <div className="absolute -top-12 left-1/2 -translate-x-1/2 w-48 h-24 bg-amber-500/15 blur-2xl pointer-events-none rounded-full" />

        {/* Header */}
        <div className="flex items-center justify-between pb-6 border-b border-neutral-800 relative z-10">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-mono tracking-[0.25em] text-amber-400 uppercase block font-semibold">
                {portalLabel}
              </span>
              <h2 className="text-lg font-serif font-medium tracking-wide text-white">
                {title}
              </h2>
            </div>
          </div>

          <button
            onClick={onCancel}
            className="p-2 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
            aria-label="Return to store"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Live Firebase Security Notice */}
        <div className="mt-5 p-3 rounded-xl bg-neutral-950/60 border border-neutral-800/80 flex items-center justify-between text-[11px] font-mono text-neutral-400">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Google Single Sign-On</span>
          </div>
          <span className="text-[10px] text-emerald-400 font-semibold uppercase">OAuth 2.0</span>
        </div>

        {/* Unauthorized Domain Helper Card */}
        {unauthorizedDomain && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs space-y-3"
          >
            <div className="flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong className="block text-amber-300 font-semibold mb-1">
                  Authorize Domain in Firebase Console
                </strong>
                <p className="text-[11px] leading-relaxed text-amber-200/90 font-mono">
                  Google Sign-In requires this domain to be added to Authorized Domains in your Firebase Console:
                </p>
              </div>
            </div>

            {/* Domain display & copy button */}
            <div className="flex items-center justify-between p-2 rounded bg-neutral-950/80 border border-amber-500/20 text-[11px] font-mono">
              <span className="truncate pr-2 select-all text-white font-mono">{unauthorizedDomain}</span>
              <button
                type="button"
                onClick={handleCopyDomain}
                className="inline-flex items-center space-x-1 px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-neutral-950 rounded text-[10px] font-bold uppercase tracking-wider transition-colors shrink-0 cursor-pointer"
              >
                {copiedDomain ? (
                  <>
                    <Check className="w-3 h-3 text-neutral-950" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3 text-neutral-950" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            {/* Direct Link to Firebase Console */}
            <a
              href="https://console.firebase.google.com/project/striped-gradient-lfbwx/authentication/settings"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center space-x-1.5 w-full py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-white rounded-lg text-xs font-mono font-medium transition-colors"
            >
              <span>Open Firebase Authorized Domains Settings</span>
              <ExternalLink className="w-3.5 h-3.5 text-neutral-400" />
            </a>

            <p className="text-[10px] text-neutral-400 leading-normal font-mono">
              Steps: Click link above &gt; Scroll to <strong>Authorized domains</strong> &gt; Click <strong>Add domain</strong> &gt; Paste domain.
            </p>
          </motion.div>
        )}

        {/* Error Notification */}
        {errorMessage && !unauthorizedDomain && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start space-x-2.5 text-xs font-mono text-red-300"
          >
            <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMessage}</span>
          </motion.div>
        )}

        {/* Primary Google Sign-in Action */}
        <div className="mt-6 space-y-3">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googleLoading}
            className="w-full py-3.5 px-4 bg-white hover:bg-neutral-100 text-neutral-900 font-semibold text-sm rounded-xl transition-all shadow-xl flex items-center justify-center space-x-3 disabled:opacity-50 cursor-pointer group"
          >
            {googleLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-neutral-900" />
                <span className="font-mono text-xs uppercase tracking-wider">Signing in with Google...</span>
              </>
            ) : (
              <>
                <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 10.04 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
                  />
                </svg>
                <span className="tracking-wide">Continue with Google</span>
              </>
            )}
          </button>

          <p className="text-[11px] text-neutral-400 text-center font-mono leading-relaxed pt-1">
            Access is restricted to authorized Google accounts only.
          </p>
        </div>

        {/* Cancel return button */}
        <div className="mt-6 pt-4 border-t border-neutral-800/80 text-center">
          <button
            type="button"
            onClick={onCancel}
            className="text-[11px] font-mono text-neutral-500 hover:text-neutral-300 uppercase tracking-wider transition-colors cursor-pointer"
          >
            ← Cancel & Return to Boutique
          </button>
        </div>
      </motion.div>
    </div>
  );
};
