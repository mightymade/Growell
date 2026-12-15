import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { signUp } from "../lib/api/auth";
import { updateProfile, changeProfilePhoto } from "../lib/api/account";
import { validateAvatarFile } from "../lib/avatar";
import { savePendingPhoto } from "../lib/pendingPhoto";
import { isPasswordValid } from "../lib/passwordPolicy";
import { checkAndStartCooldown } from "../lib/rateLimit";
import AuthLayout from "../components/AuthLayout";
import { BusyLabel } from "../components/Busy";
import { auth } from "../lib/authStyles";
import Avatar from "../components/Avatar";
import PasswordRequirements from "../components/PasswordRequirements";
import { MailIcon, LockIcon, EyeIcon, EyeOffIcon, UserIcon } from "../components/icons";
import { t } from "../i18n";

type Step = 1 | 2;

export default function Signup() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>(1);
  // Which way the step change goes, so it slides in from the matching side.
  const [dir, setDir] = useState<"fwd" | "back" | null>(null);
  const stepAnim = dir === "fwd" ? "m-step-fwd" : dir === "back" ? "m-step-back" : "";

  // Step 1 — account
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);

  // Step 2 — profile (mirrors the `farmers` table: name, phone_number, location)
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const [agreed, setAgreed] = useState(false);
  const [photoKept, setPhotoKept] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);

  function handleContinue(e: React.FormEvent) {
    e.preventDefault();
    setPasswordTouched(true);
    setError(null);
    const mail = email.trim();
    if (!mail) {
      setError(t("signup.errEmail"));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      setError(t("signup.errEmailFull"));
      return;
    }
    if (!isPasswordValid(password)) {
      setError(t("signup.errPassword"));
      return;
    }
    if (password !== confirmPassword) {
      setError(t("signup.errMatch"));
      return;
    }
    setDir("fwd");
    setStep(2);
  }

  function handlePickAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const validationError = validateAvatarFile(file);
    if (validationError) {
      setAvatarError(validationError);
      return;
    }
    setAvatarError(null);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError(t("signup.errName"));
      return;
    }
    if (!agreed) {
      setError(t("signup.errAgree"));
      return;
    }
    // Client-side friction against repeated submissions; Supabase's own
    // sign-up endpoint is rate-limited server-side regardless.
    const cooldown = checkAndStartCooldown(`signup_${email.trim().toLowerCase()}`, 15 * 1000);
    if (!cooldown.allowed) {
      setError(t("signup.wait", { s: cooldown.retryInSeconds }));
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await signUp({ email, password, name, phone, location });

      if (result.needsConfirmation) {
        // No session until the email is confirmed, so storage can't take the
        // photo yet. Keep it on this device and upload it at first login.
        if (avatarFile) setPhotoKept(await savePendingPhoto(email, avatarFile));
        setAwaitingConfirmation(true);
        return;
      }

      // The photo can only upload now — Storage's RLS needs a real
      // authenticated session, which doesn't exist until signUp above
      // actually succeeds. Best-effort: a failed photo upload shouldn't
      // block finishing signup; they can add one later from Settings.
      if (avatarFile) {
        try {
          await changeProfilePhoto(avatarFile, result.userId);
        } catch {
          // Try again at the next login instead of losing it.
          await savePendingPhoto(email, avatarFile);
        }
      }
      // The account exists now. Name, phone and place also travel with the
      // account (patch_012 copies them), so a failed save here must not
      // say "couldn't create your account": trying again would then fail
      // with "already registered".
      try {
        await updateProfile(result.userId, { name, phone, location });
      } catch (err) {
        console.warn("Profile details not saved after sign up:", err);
      }
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("signup.failed"));
    } finally {
      setLoading(false);
    }
  }

  if (awaitingConfirmation) {
    return (
      <AuthLayout>
        <div className="text-center">
          <h1 className={auth.heading}>{t("signup.checkEmail")}</h1>
          <p className={`${auth.subtitle} leading-relaxed`}>
            {t("signup.sentLink", { email })}
            {avatarFile && " " + (photoKept ? t("signup.photoLater") : t("signup.photoSettings"))}
          </p>
          <Link
            to="/login"
            className={`mt-6 inline-flex items-center justify-center ${auth.primary}`}
          >
            {t("signup.goLogin")}
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <h1 className={auth.heading}>{t("signup.title")}</h1>
      <p className={auth.subtitle}>
        {step === 1 ? t("signup.step1") : t("signup.step2")}
      </p>
      <div className="mt-4 flex w-16 gap-2 sm:mx-auto" aria-hidden>
        <div className={`h-1 flex-1 rounded-full transition-colors duration-panel ${step >= 1 ? "bg-growth-500" : "bg-canopy-900/10 max-sm:dark:bg-white/10"}`} />
        <div className={`h-1 flex-1 rounded-full transition-colors duration-panel ${step >= 2 ? "bg-growth-500" : "bg-canopy-900/10 max-sm:dark:bg-white/10"}`} />
      </div>

      {step === 1 && (
        <form onSubmit={handleContinue} className={`mt-7 ${stepAnim}`} noValidate>
          <label htmlFor="signup-email" className={auth.label}>{t("auth.email")}</label>
          <div className="relative mb-4">
            <span className={auth.iconLeft}>
              <MailIcon />
            </span>
            <input
              id="signup-email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              placeholder={t("auth.enterEmail")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={auth.input}
            />
          </div>

          <label htmlFor="signup-password" className={auth.label}>{t("auth.password")}</label>
          <div className="relative">
            <span className={auth.iconLeft}>
              <LockIcon />
            </span>
            <input
              id="signup-password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="new-password"
              placeholder={t("signup.createPassword")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={() => setPasswordTouched(true)}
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
          {(passwordTouched || password.length > 0) && <PasswordRequirements password={password} onLight />}

          <label htmlFor="signup-confirm" className={`mt-4 ${auth.label}`}>{t("signup.confirm")}</label>
          <div className="relative">
            <span className={auth.iconLeft}>
              <LockIcon />
            </span>
            <input
              id="signup-confirm"
              type={showConfirmPassword ? "text" : "password"}
              required
              autoComplete="new-password"
              placeholder={t("signup.reenter")}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={`${auth.input} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((v) => !v)}
              aria-label={showConfirmPassword ? t("auth.hidePassword") : t("auth.showPassword")}
              className={auth.iconRight}
            >
              {showConfirmPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>

          {error && <p role="alert" className={auth.error}>{error}</p>}

          <button
            type="submit"
            className={`mt-6 ${auth.primary}`}
          >
            {t("common.continue")}
          </button>

          <p className={auth.footer}>
            {t("auth.alreadyHave")}{" "}
            <Link to="/login" className={auth.link}>
              {t("auth.logInLink")}
            </Link>
          </p>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={handleCreateAccount} className={`mt-7 ${stepAnim}`} noValidate>
          <label htmlFor="signup-name" className={auth.label}>{t("signup.yourName")}</label>
          <div className="relative mb-4">
            <span className={auth.iconLeft}>
              <UserIcon size={16} />
            </span>
            <input
              id="signup-name"
              type="text"
              required
              autoComplete="name"
              placeholder={t("signup.enterName")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={auth.input}
            />
          </div>

          <label htmlFor="signup-phone" className={auth.label}>{t("signup.phone")} <span className="font-normal text-ink/55 max-sm:dark:text-parchment/55">{t("common.optional")}</span></label>
          <input
            id="signup-phone"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            placeholder="e.g. 07XX XXX XXX"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={`mb-4 ${auth.inputPlain}`}
          />

          <label htmlFor="signup-location" className={auth.label}>{t("signup.district")} <span className="font-normal text-ink/55 max-sm:dark:text-parchment/55">{t("common.optional")}</span></label>
          <input
            id="signup-location"
            type="text"
            autoComplete="address-level2"
            placeholder="e.g. Mukono"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className={`mb-4 ${auth.inputPlain}`}
          />

          <p className={auth.label}>{t("signup.photo")}</p>
          <div className="flex items-center gap-3">
            <Avatar avatarUrl={avatarPreview} name={name} size={48} />
            <label className="cursor-pointer rounded-full border border-line px-4 py-2.5 text-sm font-semibold text-ink hover:bg-parchment max-sm:dark:border-white/15 max-sm:dark:text-parchment sm:rounded-lg sm:px-3 sm:py-2 sm:font-medium">
              {avatarFile ? t("signup.changePhoto") : t("signup.addPhoto")}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePickAvatar} className="hidden" />
            </label>
          </div>
          {avatarError && <p className="mt-2 text-xs text-laterite-700">{avatarError}</p>}

          {/* Consent before any data is saved (Data Protection and Privacy Act, s.7). */}
          <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-4 text-sm leading-5 text-ink/80 ring-1 ring-line max-sm:dark:bg-night-900 max-sm:dark:text-parchment/80 max-sm:dark:ring-white/10 sm:rounded-lg sm:bg-parchment sm:p-3 sm:ring-0">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-[#15884A]"
              aria-describedby="signup-consent-note"
            />
            <span>
              {/* One sentence with the two links in place, so each language keeps its own word order. */}
              {t("signup.consent")
                .split(/(\{terms\}|\{privacy\})/)
                .map((part, i) =>
                  part === "{terms}" ? (
                    <Link key={i} to="/terms" target="_blank" className="font-medium text-growth-700 underline">
                      {t("legal.terms")}
                    </Link>
                  ) : part === "{privacy}" ? (
                    <Link key={i} to="/privacy" target="_blank" className="font-medium text-growth-700 underline">
                      {t("legal.privacy")}
                    </Link>
                  ) : (
                    part
                  ),
                )}
            </span>
          </label>
          <p id="signup-consent-note" className="mt-2 text-xs text-ink/60 max-sm:dark:text-parchment/60">
            {t("signup.canDelete")}
          </p>

          {error && <p role="alert" className={auth.error}>{error}</p>}

          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={() => {
                setDir("back");
                setStep(1);
              }}
              className={auth.secondary}
            >
              {t("common.back")}
            </button>
            <button
              type="submit"
              disabled={loading}
              className={`flex-1 ${auth.primary}`}
            >
              <BusyLabel busy={loading} label={t("signup.create")} busyLabel={t("signup.creating")} />
            </button>
          </div>
        </form>
      )}
    </AuthLayout>
  );
}
