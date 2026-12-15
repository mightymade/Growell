import { useState } from "react";
import { Link } from "react-router-dom";
import { signIn, requestPasswordReset } from "../lib/api/auth";
import { checkLoginLockout, recordLoginFailure, recordLoginSuccess, checkAndStartCooldown } from "../lib/rateLimit";
import AuthLayout from "../components/AuthLayout";
import { BusyLabel } from "../components/Busy";
import { auth } from "../lib/authStyles";
import { MailIcon, LockIcon, EyeIcon, EyeOffIcon } from "../components/icons";
import { t } from "../i18n";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [lockedFor, setLockedFor] = useState(0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    // Client-side only: friction against rapid retries, not real security —
    // see lib/rateLimit.ts. Supabase's own server-side limit is what
    // actually protects this endpoint.
    const lock = checkLoginLockout(email);
    if (lock.locked) {
      setLockedFor(lock.retryInSeconds);
      setError(t("auth.tooMany", { s: lock.retryInSeconds }));
      return;
    }

    setLoading(true);
    try {
      await signIn(email, password);
      recordLoginSuccess(email);
    } catch (err) {
      recordLoginFailure(email);
      setError(err instanceof Error ? err.message : t("auth.loginFailed"));
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    if (!email) {
      setError(t("auth.emailFirst"));
      return;
    }
    const cooldown = checkAndStartCooldown(`reset_${email.trim().toLowerCase()}`, 60 * 1000);
    if (!cooldown.allowed) {
      setError(t("auth.resetJustSent", { s: cooldown.retryInSeconds }));
      return;
    }
    setError(null);
    try {
      await requestPasswordReset(email);
      setResetSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("auth.resetFailed"));
    }
  }


  return (
    <AuthLayout>
      <h1 className={auth.heading}>{t("auth.welcomeBack")}</h1>
      <p className={auth.subtitle}>{t("auth.loginSubtitle")}</p>

      <form onSubmit={handleSubmit} className="mt-7" noValidate>
        <label htmlFor="login-email" className={auth.label}>{t("auth.email")}</label>
        <div className="relative mb-4">
          <span className={auth.iconLeft}>
            <MailIcon />
          </span>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            enterKeyHint="next"
            inputMode="email"
            placeholder={t("auth.enterEmail")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={auth.input}
          />
        </div>

        <div className="mb-2 flex items-center justify-between">
          <label htmlFor="login-password" className="block text-sm font-semibold text-ink/80 max-sm:dark:text-parchment/80 sm:font-medium">{t("auth.password")}</label>
          <button
            type="button"
            onClick={handleForgotPassword}
            className="-my-3 -mr-1 inline-flex min-h-11 items-center px-1 text-sm font-semibold text-growth-700 hover:underline max-sm:dark:text-[#7EE0A6] md:my-0 md:mr-0 md:min-h-0 md:px-0"
          >
            {t("auth.forgot")}
          </button>
        </div>
        <div className="relative">
          <span className={auth.iconLeft}>
            <LockIcon />
          </span>
          <input
            id="login-password"
            type={showPassword ? "text" : "password"}
            required
            autoComplete="current-password"
            enterKeyHint="go"
            placeholder={t("auth.enterPassword")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${auth.input} pr-11`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
            className={auth.iconRight}
          >
            {showPassword ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        </div>


        {resetSent && (
          <p className="mt-4 rounded-lg bg-sky-100 px-4 py-3 text-sm text-sky-700">
            {t("auth.checkEmailReset")}
          </p>
        )}
        {error && (
          <p role="alert" className={auth.error}>
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading || lockedFor > 0}
          className={`mt-6 ${auth.primary}`}
        >
          <BusyLabel busy={loading} label={t("auth.logIn")} busyLabel={t("auth.loggingIn")} />
        </button>

        <p className={auth.footer}>
          {t("auth.noAccount")}{" "}
          <Link to="/signup" className={auth.link}>
            {t("auth.signUp")}
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
