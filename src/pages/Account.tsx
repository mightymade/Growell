import { signOutAndLog } from "../lib/api/audit";
import { useTipsReset } from "../hooks/useTips";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import type { LayoutContext } from "../components/AppLayout";
import { useAllFieldAlerts } from "../hooks/useAllFieldAlerts";
import { useIsPhone } from "../hooks/useIsPhone";
import Modal from "../components/Modal";
import { useFarmerProfile } from "../hooks/useFarmerProfile";
import { updateProfile, requestEmailChange, changePassword, setAccountActive, changeProfilePhoto, deleteMyAccount } from "../lib/api/account";
import { supabase } from "../lib/supabase";
import { validateAvatarFile } from "../lib/avatar";
import { isPasswordValid } from "../lib/passwordPolicy";
import { checkAndStartCooldown } from "../lib/rateLimit";
import Avatar from "../components/Avatar";
import PasswordRequirements from "../components/PasswordRequirements";
import { LogoutIcon, CameraIcon, UserIcon, LockIcon, SunIcon, ChevronRightIcon, ShieldIcon, BellIcon, EditIcon } from "../components/icons";
import NotificationSettings from "../components/NotificationSettings";
import { useIsAdmin } from "../hooks/useIsAdmin";
import { downloadMyData } from "../lib/api/export";
import { clearCache } from "../lib/queryClient";
import { DELETED_KEY } from "../lib/legal";
import { SettingsSkeleton } from "../components/Skeleton";
import ThemeToggle from "../components/ThemeToggle";
import { BusyLabel } from "../components/Busy";
import { LANGS, setLang, t, useLang } from "../i18n";

const inputClass =
  "h-[52px] w-full rounded-2xl md:h-10 md:rounded-full md:rounded-lg border border-canopy-900/12 bg-white px-4 text-base text-ink transition-colors placeholder:text-ink/65 hover:border-canopy-900/25 focus:border-growth-500 focus:outline-none focus:ring-[3px] focus:ring-growth-500/15 dark:border-white/15 dark:bg-night-950 dark:text-parchment dark:placeholder:text-parchment/65 dark:hover:border-white/25";
const labelClass = "mb-2 block text-sm font-medium text-ink/80 dark:text-parchment/80";
const primaryButton =
  "h-[52px] rounded-full bg-growth-600 px-6 md:h-10 md:rounded-lg md:px-5 text-sm font-semibold text-white transition-colors hover:bg-growth-700 disabled:opacity-50";

type Section = "profile" | "password" | "notifications" | "appearance" | "account";
const SECTIONS: Array<{ id: Section; label: string; Icon: (p: { size?: number }) => JSX.Element }> = [
  { id: "profile", label: "Profile", Icon: UserIcon },
  { id: "password", label: "Password", Icon: LockIcon },
  { id: "notifications", label: "Notifications", Icon: BellIcon },
  { id: "appearance", label: "Appearance", Icon: SunIcon },
  { id: "account", label: "Account", Icon: LogoutIcon },
];

export default function Account() {
  const { profile, loading, refetch } = useFarmerProfile();
  // The open section lives in the URL (?section=password), so a refresh or
  // a shared link lands on the same section.
  // Phones: each section is its own screen at /settings/<section>, and
  // /settings itself is the list of sections.
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const isPhone = useIsPhone();
  const { isAdmin } = useIsAdmin();
  const { fields } = useOutletContext<LayoutContext>();
  const { alerts } = useAllFieldAlerts();
  const routeSection = useParams().section;
  const fromRoute = SECTIONS.find((x) => x.id === routeSection)?.id;
  const fromQuery = SECTIONS.find((x) => x.id === params.get("section"))?.id;
  const section: Section | null = isPhone ? fromRoute ?? null : fromRoute ?? fromQuery ?? "profile";
  const openSection = (id: Section) =>
    isPhone ? navigate(`/settings/${id}`) : setParams(id === "profile" ? {} : { section: id }, { replace: true });
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [emailChangePending, setEmailChangePending] = useState(false);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [confirmingDeactivate, setConfirmingDeactivate] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [deactivateError, setDeactivateError] = useState<string | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const profileDirty =
    !!profile &&
    (name !== profile.name || email !== profile.email || phone !== (profile.phone_number ?? "") || location !== (profile.location ?? ""));

  useEffect(() => {
    if (profile) {
      setName(profile.name);
      setEmail(profile.email);
      setPhone(profile.phone_number ?? "");
      setLocation(profile.location ?? "");
    }
  }, [profile]);

  async function handleSignOut() {
    setSignOutError(null);
    const { error } = await signOutAndLog("button");
    if (error) setSignOutError("Couldn't sign out. Please check your connection and try again.");
  }

  // Changing your photo saves immediately, the moment you pick a file —
  // it's a distinct action, not one more field waiting on "Save changes".
  async function handlePickAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !profile) return;

    const validationError = validateAvatarFile(file);
    if (validationError) {
      setAvatarError(validationError);
      return;
    }
    // Friction against accidental repeated uploads (e.g. a slow tap
    // registering twice) — not a real security limit, see lib/rateLimit.ts.
    const cooldown = checkAndStartCooldown(`avatar_${profile.id}`, 5 * 1000);
    if (!cooldown.allowed) return;

    setAvatarError(null);
    setUploadingAvatar(true);
    try {
      await changeProfilePhoto(file, profile.id);
      await refetch();
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "Couldn't upload that photo.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSavingProfile(true);
    setProfileError(null);
    setProfileSaved(false);
    setEmailChangePending(false);

    try {
      // Email lives in Supabase Auth, not the farmers table — changing it
      // goes through its own confirmation flow, separate from the rest.
      if (email.trim() !== profile.email) {
        await requestEmailChange(email.trim());
        setEmailChangePending(true);
      }
      await updateProfile(profile.id, { name, phone, location });
      setProfileSaved(true);
      refetch();
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Couldn't save your profile. Please try again.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordTouched(true);
    setPasswordError(null);
    setPasswordSaved(false);
    if (!isPasswordValid(newPassword)) {
      setPasswordError("Your new password doesn't meet all the requirements below yet.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords don't match.");
      return;
    }
    setSavingPassword(true);
    try {
      await changePassword(newPassword);
      setPasswordSaved(true);
      setNewPassword("");
      setConfirmPassword("");
      setPasswordTouched(false);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Couldn't update your password. Please try again.");
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleDeactivate() {
    if (!profile) return;
    setDeactivating(true);
    setDeactivateError(null);
    try {
      await setAccountActive(profile.id, false);
      await signOutAndLog("deactivated");
    } catch (err) {
      setDeactivateError(err instanceof Error ? err.message : "Couldn't deactivate your account. Please try again.");
      setDeactivating(false);
    }
  }

  if (loading) return <SettingsSkeleton />;
  if (!profile) return null;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-5 hidden font-display text-2xl font-semibold tracking-tight text-ink dark:text-parchment md:block">Settings</h1>

      {/* Phones: the Settings screen is a profile card and grouped lists; each row opens its section. */}
      {isPhone && !section && (
        <div className="space-y-6">
          <section className="flex flex-col items-center rounded-hero bg-white px-5 pb-5 pt-6 text-center ring-1 ring-line dark:bg-night-900 dark:ring-white/5">
            <Avatar avatarUrl={profile.avatar_url} name={profile.name} size={80} className="text-2xl" fallbackClassName="bg-tint-mint text-growth-700 dark:text-growth-500" />
            <p className="mt-3 font-display text-2xl font-bold tracking-tight text-ink dark:text-parchment">{profile.name}</p>
            <p className="mt-0.5 max-w-full truncate text-sm text-ink/65 dark:text-parchment/65">{profile.email}</p>
            <button
              onClick={() => openSection("profile")}
              className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-parchment px-4 text-sm font-semibold text-ink active:bg-parchment-dark dark:bg-white/5 dark:text-parchment"
            >
              <EditIcon size={16} />
              Edit profile
            </button>
            <dl className="mt-5 grid w-full grid-cols-3 gap-2">
              {[
                { label: "Fields", value: String(fields.length), tile: "bg-tint-mint" },
                { label: "Hectares", value: fields.reduce((n, f) => n + (f.area_hectares ?? 0), 0).toFixed(2), tile: "bg-tint-sky" },
                { label: "Answered", value: String(alerts.filter((a) => a.status !== "open").length), tile: "bg-tint-sand" },
              ].map((t) => (
                <div key={t.label} className={`flex flex-col-reverse rounded-[20px] px-2 py-3 ${t.tile}`}>
                  <dt className="text-xs font-semibold text-ink/70 dark:text-parchment/70">{t.label}</dt>
                  <dd className="font-display text-xl font-extrabold tabular-nums text-ink dark:text-parchment">{t.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <nav aria-label="Settings sections" className="overflow-hidden rounded-card bg-white ring-1 ring-line dark:bg-night-900 dark:ring-white/5">
            {SECTIONS.filter((x) => x.id !== "account").map(({ id, label, Icon }) => (
              <SettingsRow key={id} onClick={() => openSection(id)} icon={<Icon size={18} />} tint={ROW_TINT[id]} label={label} note={ROW_NOTE[id]} />
            ))}
          </nav>

          <div className="overflow-hidden rounded-card bg-white ring-1 ring-line dark:bg-night-900 dark:ring-white/5">
            <SettingsRow onClick={() => openSection("account")} icon={<LogoutIcon size={18} />} tint={ROW_TINT.account} label="Account and your data" note="Sign out, download or delete your data" />
            <SettingsRow onClick={() => navigate("/privacy")} icon={<ShieldIcon size={18} />} tint="bg-parchment text-ink/70 dark:bg-white/5 dark:text-parchment/70" label="Privacy policy" />
            <SettingsRow onClick={() => navigate("/terms")} icon={<ShieldIcon size={18} />} tint="bg-parchment text-ink/70 dark:bg-white/5 dark:text-parchment/70" label="Terms of use" />
          </div>

          {isAdmin && (
            <div className="overflow-hidden rounded-card bg-white ring-1 ring-line dark:bg-night-900 dark:ring-white/5">
              <SettingsRow onClick={() => navigate("/admin")} icon={<ShieldIcon size={18} />} tint="bg-ink text-white dark:bg-parchment dark:text-night-950" label="Admin" />
            </div>
          )}
        </div>
      )}

      {section && (
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[220px_1fr] md:items-start">
        {/* Section menu: a column on computers. Phones use the list above. */}
        <nav
          aria-label="Settings sections"
          className="hidden md:sticky md:top-4 md:flex md:flex-col md:gap-1 md:rounded-card md:rounded-xl md:bg-white md:p-2 md:shadow-e1 md:dark:bg-night-900"
        >
          {SECTIONS.map(({ id, label, Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                onClick={() => openSection(id)}
                aria-current={active ? "page" : undefined}
                className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-growth-50 text-growth-700 dark:bg-growth-700/20 dark:text-growth-500"
                    : "text-ink/70 hover:bg-parchment hover:text-ink dark:text-parchment/70 dark:hover:bg-white/5 dark:hover:text-parchment"
                }`}
              >
                <Icon size={16} />
                {label}
              </button>
            );
          })}
        </nav>

        {/* Keyed by section so switching sections cross-fades the panel. */}
        <div key={section} className="m-page rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 sm:p-7 md:rounded-xl md:shadow-e1 md:ring-0">
          {section === "profile" && (
            <form id="settings-profile-form" onSubmit={handleSaveProfile} noValidate className={isPhone && profileDirty ? "pb-24" : undefined}>
              <PanelHeading title="Profile" note="Your name and how Growell can reach you." />

              <div className="mb-7 flex flex-col items-center gap-4 text-center md:flex-row md:flex-wrap md:gap-5 md:text-left">
                <div className="relative">
                  <Avatar avatarUrl={profile.avatar_url} name={profile.name} size={88} className="text-3xl" fallbackClassName="bg-tint-mint text-growth-700 dark:text-growth-500" />
                  <label
                    className={`absolute bottom-0 right-0 hidden h-8 w-8 items-center justify-center rounded-full bg-growth-600 text-white shadow ring-[3px] ring-white dark:ring-night-900 md:flex ${
                      uploadingAvatar ? "opacity-50" : "cursor-pointer hover:bg-growth-700"
                    }`}
                    title="Change photo"
                  >
                    <CameraIcon size={15} />
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePickAvatar} disabled={uploadingAvatar} className="hidden" />
                  </label>
                </div>
                <div>
                  <label
                    className={`inline-flex h-11 items-center gap-2 rounded-full md:rounded-lg border border-canopy-900/12 px-4 text-sm font-medium text-ink transition-colors active:bg-parchment dark:border-white/15 dark:text-parchment md:h-10 ${
                      uploadingAvatar ? "opacity-50" : "cursor-pointer hover:bg-parchment dark:hover:bg-white/5"
                    }`}
                  >
                    <span className="md:hidden" aria-hidden>
                      <CameraIcon size={15} />
                    </span>
                    <BusyLabel busy={uploadingAvatar} label={isPhone ? "Change photo" : "Upload new photo"} busyLabel="Uploading…" />
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePickAvatar} disabled={uploadingAvatar} className="hidden" />
                  </label>
                  {avatarError ? (
                    <p className="mt-2 text-xs text-laterite-700">{avatarError}</p>
                  ) : (
                    <p className="mt-2 text-xs text-ink/65 dark:text-parchment/65">JPG, PNG or WEBP, up to 2 MB.</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-x-5 gap-y-4 lg:grid-cols-2">
                <Field id="settings-name" label="Name">
                  <input id="settings-name" type="text" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
                </Field>
                <Field id="settings-phone" label="Phone number">
                  <input
                    id="settings-phone"
                    type="tel"
                    autoComplete="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 07XX XXX XXX"
                    className={inputClass}
                  />
                </Field>
                <Field id="settings-email" label="Email">
                  <input
                    id="settings-email"
                    type="email"
                    required
                    autoComplete="email"
                    inputMode="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field id="settings-location" label="District / location">
                  <input
                    id="settings-location"
                    type="text"
                    autoComplete="address-level2"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Mukono"
                    className={inputClass}
                  />
                </Field>
              </div>

              {profileError && <Notice tone="error">{profileError}</Notice>}
              {emailChangePending && (
                <Notice tone="info">Confirmation link sent to your new email. The change takes effect once you open it.</Notice>
              )}

              <div className="mt-7 hidden items-center gap-3 border-t border-canopy-900/5 pt-5 dark:border-white/5 md:flex">
                <button type="submit" disabled={savingProfile} className={primaryButton}>
                  <BusyLabel busy={savingProfile} label="Save changes" busyLabel="Saving…" />
                </button>
                {profileSaved && !emailChangePending && <span role="status" className="m-in text-sm text-growth-700 dark:text-growth-500">Saved</span>}
              </div>

              {/* Phones: a Save bar floats above the tab bar once something has
                  changed. It is rendered on the page body (outside the animated
                  page wrapper, which would otherwise pin it to the card) and
                  submits this form through its id. */}
              {isPhone &&
                (profileDirty || savingProfile) &&
                createPortal(
                  <div className="m-in phone-above-tabbar fixed inset-x-4 z-30 rounded-card md:rounded-xl bg-white p-3 shadow-e3 dark:bg-night-900">
                    <button type="submit" form="settings-profile-form" disabled={savingProfile} className={`${primaryButton} h-12 w-full text-base`}>
                      <BusyLabel busy={savingProfile} label="Save changes" busyLabel="Saving…" />
                    </button>
                  </div>,
                  document.body,
                )}
              {isPhone &&
                profileSaved &&
                !emailChangePending &&
                createPortal(
                  <span
                    role="status"
                    className="m-in fixed inset-x-0 top-[calc(var(--mtop)+var(--safe-top)+12px)] z-30 mx-auto w-fit rounded-full bg-growth-600 px-4 py-2 text-sm font-medium text-white shadow-e2"
                  >
                    Saved
                  </span>,
                  document.body,
                )}
            </form>
          )}

          {section === "password" && (
            <form onSubmit={handleChangePassword} noValidate className="max-w-md">
              <PanelHeading title="Password" note="Choose a new password you don't use anywhere else." />

              <Field id="settings-new-password" label="New password">
                <input
                  id="settings-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  onBlur={() => setPasswordTouched(true)}
                  placeholder="Enter a new password"
                  className={inputClass}
                />
              </Field>
              {(passwordTouched || newPassword.length > 0) && <PasswordRequirements password={newPassword} />}

              <div className="mt-4">
                <Field id="settings-confirm-password" label="Confirm new password">
                  <input
                    id="settings-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter the new password"
                    className={inputClass}
                  />
                </Field>
              </div>

              {passwordError && <Notice tone="error">{passwordError}</Notice>}

              <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-canopy-900/5 pt-5 dark:border-white/5">
                <button type="submit" disabled={savingPassword} className={`${primaryButton} max-md:h-12 max-md:w-full max-md:text-base`}>
                  <BusyLabel busy={savingPassword} label="Update password" busyLabel="Updating…" />
                </button>
                {passwordSaved && <span role="status" className="m-in text-sm text-growth-700 dark:text-growth-500">Password updated</span>}
              </div>
            </form>
          )}

          {section === "notifications" && (
            <div>
              <PanelHeading title="Notifications" note="Choose what Growell tells you about, how, and when." />
              <NotificationSettings />
            </div>
          )}

          {section === "appearance" && (
            <div>
              <PanelHeading title="Appearance" note="Choose how Growell looks on this device." />
              <ThemeToggle bare />
              <LanguageSetting />
              <TipsSetting />
            </div>
          )}

          {section === "account" && (
            <div>
              <PanelHeading title="Account" note="Sign out, get a copy of your data, or close your account." />

              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-canopy-900/5 pb-6 dark:border-white/5">
                <div>
                  <p className="text-sm font-medium text-ink dark:text-parchment">Sign out</p>
                  <p className="mt-1 text-sm text-ink/65 dark:text-parchment/65">Signed in as {profile.email}</p>
                </div>
                <button
                  onClick={() => (isPhone ? setConfirmingSignOut(true) : handleSignOut())}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full md:rounded-lg border border-canopy-900/12 px-4 text-base font-medium text-ink transition-colors hover:bg-parchment active:bg-parchment dark:border-white/15 dark:text-parchment dark:hover:bg-white/5 md:h-10 md:w-auto md:text-sm"
                >
                  <LogoutIcon size={15} />
                  Sign out
                </button>
                {signOutError && <p role="alert" className="w-full text-xs text-laterite-700">{signOutError}</p>}
              </div>

              <YourData email={profile.email} />

              <div className="pt-6">
                <p className="text-sm font-medium text-ink dark:text-parchment">Deactivate account</p>
                {!confirmingDeactivate || isPhone ? (
                  <>
                    <p className="mt-1 max-w-lg text-sm text-ink/65 dark:text-parchment/65">
                      Hides your fields and data until you log in again and reactivate. Nothing is deleted. To delete your
                      account, see "Your data" above.
                    </p>
                    <button
                      onClick={() => setConfirmingDeactivate(true)}
                      className="mt-4 inline-flex h-12 w-full items-center justify-center rounded-full md:rounded-lg border border-laterite-700/25 px-4 text-base font-medium text-laterite-700 transition-colors hover:bg-laterite-50 active:bg-laterite-50 md:h-10 md:w-auto md:text-sm"
                    >
                      Deactivate account
                    </button>
                  </>
                ) : (
                  <div className="mt-3 max-w-lg rounded-lg bg-laterite-50 p-4">
                    <p className="text-sm text-laterite-700">
                      You'll be signed out straight away. Log back in any time to reactivate, and your fields and
                      history will be exactly as you left them.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        onClick={() => setConfirmingDeactivate(false)}
                        disabled={deactivating}
                        className="h-9 rounded-lg border border-laterite-700/20 bg-white px-3 text-sm font-medium text-ink hover:bg-parchment disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleDeactivate}
                        disabled={deactivating}
                        className="h-9 rounded-lg bg-laterite-700 px-3 text-sm font-semibold text-white hover:bg-laterite-700/90 disabled:opacity-50"
                      >
                        <BusyLabel busy={deactivating} label="Yes, deactivate" busyLabel="Deactivating…" />
                      </button>
                    </div>
                    {deactivateError && <p role="alert" className="mt-2 text-xs text-laterite-700">{deactivateError}</p>}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      )}

      {/* Phones: sign out and deactivate are confirmed in bottom sheets. */}
      <Modal
        open={isPhone && confirmingSignOut}
        onClose={() => setConfirmingSignOut(false)}
        role="alertdialog"
        title="Sign out of Growell?"
        description={`You can sign back in any time as ${profile.email}.`}
        footer={
          <>
            <button onClick={() => setConfirmingSignOut(false)} data-autofocus className="rounded-full md:rounded-lg border border-canopy-900/15 text-base font-medium text-ink dark:border-white/15 dark:text-parchment">
              Stay signed in
            </button>
            <button onClick={handleSignOut} className="rounded-full md:rounded-lg bg-ink text-base font-semibold text-white dark:bg-parchment dark:text-ink">
              Sign out
            </button>
          </>
        }
      />
      <Modal
        open={isPhone && confirmingDeactivate}
        onClose={() => !deactivating && setConfirmingDeactivate(false)}
        role="alertdialog"
        title="Deactivate your account?"
        description="You'll be signed out straight away. Log back in any time to reactivate, and your fields and history will be exactly as you left them."
        footer={
          <>
            <button onClick={() => setConfirmingDeactivate(false)} disabled={deactivating} data-autofocus className="rounded-full md:rounded-lg border border-canopy-900/15 text-base font-medium text-ink disabled:opacity-50 dark:border-white/15 dark:text-parchment">
              Keep my account
            </button>
            <button onClick={handleDeactivate} disabled={deactivating} className="rounded-full md:rounded-lg bg-laterite-700 text-base font-semibold text-white disabled:opacity-50">
              <BusyLabel busy={deactivating} label="Yes, deactivate" busyLabel="Deactivating…" />
            </button>
          </>
        }
      >
        {deactivateError && <p role="alert" className="pb-2 text-sm text-laterite-700">{deactivateError}</p>}
      </Modal>
    </div>
  );
}

function PanelHeading({ title, note }: { title: string; note: string }) {
  return (
    <div className="mb-5 md:mb-6">
      {/* Phones show the section name in the top bar, so only the note here. */}
      <h2 className="sr-only font-display md:not-sr-only text-lg font-semibold text-ink dark:text-parchment md:block">{title}</h2>
      <p className="text-sm text-ink/65 dark:text-parchment/65 md:mt-1">{note}</p>
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {children}
    </div>
  );
}

function Notice({ tone, children }: { tone: "error" | "info"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : undefined}
      className={`mt-5 rounded-lg px-4 py-3 text-sm ${
        tone === "error" ? "bg-laterite-50 text-laterite-700" : "bg-sky-100 text-sky-700"
      }`}
    >
      {children}
    </p>
  );
}

/** Right of access and deletion (Data Protection and Privacy Act, s.24 and s.16). */
function YourData({ email }: { email: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const btn =
    "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full md:rounded-lg border border-canopy-900/12 px-4 text-base font-medium text-ink transition-colors hover:bg-parchment active:bg-parchment disabled:opacity-50 dark:border-white/15 dark:text-parchment dark:hover:bg-white/5 md:h-10 md:w-auto md:text-sm";

  return (
    <div className="space-y-6 border-b border-canopy-900/5 py-6 dark:border-white/5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-lg">
          <p className="text-sm font-medium text-ink dark:text-parchment">Download your data</p>
          <p className="mt-1 text-sm text-ink/65 dark:text-parchment/65">
            A file with your profile, fields, satellite readings, weather, alerts and answers.
          </p>
        </div>
        <button
          type="button"
          className={btn}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            setDone(false);
            try {
              await downloadMyData();
              setDone(true);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Couldn't prepare your data. Please try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <BusyLabel busy={busy} label="Download my data" busyLabel="Preparing…" />
        </button>
        {error && <p role="alert" className="w-full text-xs text-laterite-700">{error}</p>}
        {done && <p role="status" className="w-full text-xs text-growth-700">Your download has started.</p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-lg">
          <p className="text-sm font-medium text-ink dark:text-parchment">Delete your account</p>
          <p className="mt-1 text-sm text-ink/65 dark:text-parchment/65">
            Deletes your account and all your data straight away, and emails you a confirmation. This can't be undone.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDeleting(true)}
          className="inline-flex h-12 w-full items-center justify-center rounded-full md:rounded-lg border border-laterite-700/25 px-4 text-base font-medium text-laterite-700 transition-colors hover:bg-laterite-50 active:bg-laterite-50 md:h-10 md:w-auto md:text-sm"
        >
          Delete my account
        </button>
      </div>
      <DeleteAccountDialog open={deleting} email={email} onClose={() => setDeleting(false)} />
      <p className="text-sm text-ink/65 dark:text-parchment/65">
        How we handle your data:{" "}
        <Link to="/privacy" className="font-medium text-growth-700 hover:underline dark:text-growth-500">Privacy Policy</Link>
        {" · "}
        <Link to="/terms" className="font-medium text-growth-700 hover:underline dark:text-growth-500">Terms of Use</Link>
      </p>
    </div>
  );
}

/** Asks for the password, then deletes the account and everything in it. */
function DeleteAccountDialog({ open, email, onClose }: { open: boolean; email: string; onClose: () => void }) {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPassword("");
      setError(null);
    }
  }, [open]);

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!password) {
      setError("Enter your password to confirm.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await deleteMyAccount(password);
      try {
        sessionStorage.setItem(DELETED_KEY, JSON.stringify({ ...result, at: new Date().toISOString() }));
      } catch {
        // the page still shows a general confirmation
      }
      // The account no longer exists: forget the session on this device only.
      clearCache();
      await supabase.auth.signOut({ scope: "local" });
      navigate("/account-deleted", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete your account. Please try again.");
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      dismissible={!busy}
      role="alertdialog"
      size="md"
      title="Delete your account?"
      description="This deletes everything straight away and can't be undone."
    >
      <form onSubmit={confirm} className="pb-4" noValidate>
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink/80 dark:text-parchment/80">
          <li>Your profile, photo and login ({email})</li>
          <li>All your fields, satellite readings and weather records</li>
          <li>All your alerts and your answers to them</li>
          <li>Your name and email are removed from our activity record</li>
        </ul>
        <p className="mt-3 text-sm text-ink/70 dark:text-parchment/70">
          Want a copy first? Close this and use "Download my data".
        </p>
        <label htmlFor="delete-password" className="mt-4 block text-sm font-medium text-ink dark:text-parchment">
          Enter your password to confirm
        </label>
        <input
          id="delete-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          data-autofocus
          className="mt-2 h-12 w-full rounded-full md:rounded-lg border border-canopy-900/12 bg-white px-3 text-base text-ink focus:border-laterite-600 focus:outline-none focus:ring-[3px] focus:ring-laterite-600/15 dark:border-white/15 dark:bg-night-950 dark:text-parchment md:h-10 md:text-sm"
        />
        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-laterite-50 px-3 py-2 text-sm text-laterite-700">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 md:flex-row md:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="h-12 rounded-full md:rounded-lg border border-canopy-900/15 px-4 text-sm font-medium text-ink hover:bg-parchment disabled:opacity-50 dark:border-white/15 dark:text-parchment dark:hover:bg-white/5 md:h-10"
          >
            Keep my account
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-12 rounded-full md:rounded-lg bg-laterite-700 px-4 text-sm font-semibold text-white hover:bg-laterite-700/90 disabled:opacity-60 md:h-10"
          >
            <BusyLabel busy={busy} label="Delete my account" busyLabel="Deleting…" />
          </button>
        </div>
      </form>
    </Modal>
  );
}

const ROW_TINT: Record<string, string> = {
  profile: "bg-tint-mint text-growth-700",
  password: "bg-tint-sand text-[#7A5A00] dark:text-[#E8C766]",
  notifications: "bg-tint-peach text-laterite-700",
  appearance: "bg-tint-lilac text-[#4B3BA8] dark:text-[#C9BEFF]",
  account: "bg-tint-sky text-sky-700",
};
const ROW_NOTE: Record<string, string> = {
  profile: "Name, phone and photo",
  password: "Change your password",
  notifications: "Alerts, reports, reminders, quiet hours",
  appearance: "Light, dark or match your phone",
};

/** One 64px row in a grouped settings list: icon bubble, label, short note, chevron. */
function SettingsRow({ onClick, icon, tint, label, note }: { onClick: () => void; icon: ReactNode; tint: string; label: string; note?: string }) {
  return (
    <button
      onClick={onClick}
      className="flex min-h-16 w-full items-center gap-3 border-b border-line px-4 py-2 text-left last:border-0 active:bg-parchment dark:border-white/5 dark:active:bg-white/5"
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tint}`} aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-ink dark:text-parchment">{label}</span>
        {note && <span className="block line-clamp-2 text-sm text-ink/60 dark:text-parchment/60">{note}</span>}
      </span>
      <span className="text-ink/35 dark:text-parchment/35" aria-hidden>
        <ChevronRightIcon size={18} />
      </span>
    </button>
  );
}

/** Appearance: replay the tutorial tours after they were finished or skipped. */
/** English or Luganda (draft), for the app on this device. Messages stay in English for now. */
function LanguageSetting() {
  const lang = useLang();
  const note = LANGS.find((l) => l.id === lang)?.note;
  return (
    <div className="mt-8 border-t border-line pt-6 dark:border-white/5">
      <h3 id="lang-heading" className="text-base font-semibold text-ink dark:text-parchment">
        {t("settings.language")}
      </h3>
      <p className="mt-1 text-sm text-ink/65 dark:text-parchment/65">{t("settings.languageHint")}</p>
      <div role="radiogroup" aria-labelledby="lang-heading" className="mt-4 flex flex-wrap gap-2">
        {LANGS.map((l) => (
          <button
            key={l.id}
            type="button"
            role="radio"
            aria-checked={lang === l.id}
            lang={l.id}
            onClick={() => {
              if (l.id === lang) return;
              setLang(l.id);
            }}
            className={`inline-flex h-11 items-center rounded-full border px-5 text-sm font-semibold md:h-10 ${
              lang === l.id
                ? "border-growth-600 bg-growth-600 text-white"
                : "border-line text-ink hover:bg-parchment dark:border-white/15 dark:text-parchment dark:hover:bg-white/5"
            }`}
          >
            {l.label}
          </button>
        ))}
      </div>
      {note && <p className="mt-2 text-sm text-ink/65 dark:text-parchment/65">{note}</p>}
    </div>
  );
}

function TipsSetting() {
  const { dismissedCount, reset } = useTipsReset();
  const [done, setDone] = useState(false);
  return (
    <div className="mt-8 border-t border-line pt-6 dark:border-white/5">
      <h3 className="text-base font-semibold text-ink dark:text-parchment">Tutorial</h3>
      <p className="mt-1 text-sm text-ink/65 dark:text-parchment/65">A short guided tour of Home, a field's page and Notifications, shown the first time you open each.</p>
      <button
        type="button"
        onClick={() => {
          reset();
          setDone(true);
        }}
        disabled={dismissedCount === 0}
        className="mt-4 inline-flex h-11 items-center rounded-full bg-parchment px-5 text-sm font-semibold text-ink hover:bg-parchment-dark disabled:opacity-50 dark:bg-white/5 dark:text-parchment dark:hover:bg-white/10 md:h-10"
      >
        Replay the tutorial
      </button>
      <p role="status" className="mt-2 text-sm text-growth-700 dark:text-[#7EE0A6]">
        {done && dismissedCount === 0 ? "Done. The tour will start again when you open Home." : ""}
      </p>
    </div>
  );
}
