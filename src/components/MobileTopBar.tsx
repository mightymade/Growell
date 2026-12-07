import { cropBg, cropStyle } from "../lib/cropColor";
import { useEffect, useState } from "react";
import { matchPath, useLocation, useNavigate } from "react-router-dom";
import type { Field } from "../lib/types";
import Modal, { afterSheetClosed } from "./Modal";
import DeleteFieldDialog from "./DeleteFieldDialog";
import CropThumb from "./CropThumb";
import Avatar from "./Avatar";
import { roundButton } from "../lib/uiClasses";
export { roundButton };
import NotificationBell from "./NotificationBell";
import { useFarmerProfile } from "../hooks/useFarmerProfile";
import { ChevronDownIcon, ChevronLeftIcon, CheckIcon, MoreIcon, TrashIcon } from "./icons";

export const SETTINGS_SECTIONS: Record<string, string> = {
  profile: "Profile",
  password: "Password",
  notifications: "Notifications",
  appearance: "Appearance",
  account: "Account",
};



/** "Good morning" / "Good afternoon" / "Good evening" by the phone's clock. */
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/**
 * The phone top bar, pinned to the top of the screen and see-through over
 * the page until you scroll, when it gets a solid background and a
 * hairline. It names the screen you are on and holds that screen's one
 * extra action. The floating tab bar handles moving between the four main
 * screens, so nothing here repeats it. Hidden from 768px up, where the
 * sidebar takes over.
 */
export default function MobileTopBar({ fields }: { fields: Field[] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { pathname } = location;
  const [switching, setSwitching] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleting, setDeleting] = useState<Field | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const { profile, loading: profileLoading } = useFarmerProfile();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);

  const fieldMatch = matchPath("/fields/:fieldId", pathname);
  const field = fieldMatch ? fields.find((f) => f.id === fieldMatch.params.fieldId) ?? null : null;
  const section = matchPath("/settings/:section", pathname)?.params.section;

  const title = (text: string) => (
    <h1
      className={`truncate font-display font-bold tracking-tight text-ink transition-[font-size] duration-pop dark:text-parchment ${
        scrolled ? "text-lg" : "text-2xl"
      }`}
    >
      {text}
    </h1>
  );

  let left: React.ReactNode;
  let right: React.ReactNode = null;

  if (field || fieldMatch) {
    left = (
      <>
        <h1 className="sr-only">{field?.field_name ?? "Field"}</h1>
        <button onClick={() => navigate("/fields")} aria-label="Back" className={roundButton}>
          <ChevronLeftIcon size={22} />
        </button>
        <button
          onClick={() => setSwitching(true)}
          className="ml-1 flex h-11 min-w-0 items-center gap-1 rounded-full px-2 text-left text-ink active:bg-parchment-dark dark:text-parchment dark:active:bg-night-800"
          aria-haspopup="dialog"
        >
          <span className="truncate font-display text-lg font-bold tracking-tight">{field?.field_name ?? "Field"}</span>
          <span className="sr-only">. Switch field</span>
          <ChevronDownIcon size={16} />
        </button>
      </>
    );
    right = field && (
      <button onClick={() => setMenuOpen(true)} aria-label="More actions" aria-haspopup="dialog" className={roundButton}>
        <MoreIcon />
      </button>
    );
  } else if (section && SETTINGS_SECTIONS[section]) {
    left = (
      <>
        <button onClick={() => navigate("/settings")} aria-label="Back" className={roundButton}>
          <ChevronLeftIcon size={22} />
        </button>
        <h1 className="ml-3 truncate font-display text-lg font-bold tracking-tight text-ink dark:text-parchment">
          {SETTINGS_SECTIONS[section]}
        </h1>
      </>
    );
  } else if (pathname.startsWith("/home")) {
    const firstName = profile?.name?.trim().split(/\s+/)[0] ?? "";
    left = (
      <button onClick={() => navigate("/settings/profile")} className="flex min-w-0 items-center gap-3 rounded-full text-left">
        <Avatar avatarUrl={profile?.avatar_url} name={profile?.name} size={44} loading={profileLoading} fallbackClassName="bg-tint-mint text-growth-700 dark:text-growth-500" />
        <span className="min-w-0">
          <span className="block text-sm text-ink/65 dark:text-parchment/65">{greeting()}</span>
          <span className="block truncate font-display text-lg font-bold leading-6 tracking-tight text-ink dark:text-parchment">
            {firstName || "Welcome"}
          </span>
          <span className="sr-only">. Open your profile</span>
        </span>
      </button>
    );
    right = <NotificationBell tone="round" />;
  } else if (pathname === "/fields") {
    left = title("Fields");
  } else if (pathname.startsWith("/alerts")) {
    left = title("Alerts");
    right = <NotificationBell tone="round" />;
  } else if (pathname.startsWith("/notifications")) {
    // Not a tab: opened from the bell or Settings, so it has a way back.
    left = (
      <>
        <button onClick={() => (location.key !== "default" ? navigate(-1) : navigate("/home"))} aria-label="Back" className={roundButton}>
          <ChevronLeftIcon size={22} />
        </button>
        <h1 className="ml-3 truncate font-display text-lg font-bold tracking-tight text-ink dark:text-parchment">Notifications</h1>
      </>
    );
  } else if (pathname.startsWith("/settings")) {
    left = title("Settings");
  }

  return (
    <>
      <header
        data-topbar
        className={`phone-topbar fixed inset-x-0 top-0 z-40 flex items-center justify-between gap-2 px-5 transition-colors duration-pop md:hidden ${
          scrolled ? "border-b border-line bg-parchment/95 dark:border-white/5 dark:bg-night-950/95" : "border-b border-transparent bg-parchment dark:bg-night-950"
        }`}
      >
        <div className="flex min-w-0 items-center gap-1">{left}</div>
        {right}
      </header>

      {/* Switch to another field without going back to the list. */}
      <Modal open={switching} onClose={() => setSwitching(false)} title="Your fields" size="md">
        <ul className="-mx-2 pb-2">
          {fields.map((f) => {
            const current = f.id === field?.id;
            return (
              <li key={f.id}>
                <button
                  onClick={() => {
                    setSwitching(false);
                    afterSheetClosed(() => navigate(`/fields/${f.id}`, { replace: true }));
                  }}
                  aria-current={current ? "page" : undefined}
                  className="flex min-h-14 w-full items-center gap-3 rounded-lg px-2 text-left active:bg-parchment dark:active:bg-white/5"
                >
                  <CropThumb fieldId={f.id} cropType={f.crop_type} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-medium text-ink dark:text-parchment">{f.field_name}</span>
                    <span className="block truncate text-sm text-ink/70 dark:text-parchment/70">
                      <span className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-[0.05em] ${cropBg}`} style={cropStyle(f.crop_type)} aria-hidden />
                      {f.crop_type ?? "Crop not set"}
                    </span>
                  </span>
                  {current && (
                    <span className="text-growth-600" aria-hidden>
                      <CheckIcon size={18} />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </Modal>

      {/* More actions for this field, as a bottom sheet. */}
      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title={field?.field_name ?? "Field"} size="sm">
        <div className="pb-2">
          <button
            onClick={() => {
              setMenuOpen(false);
              afterSheetClosed(() => setDeleting(field));
            }}
            className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 text-left text-base font-medium text-laterite-700 active:bg-laterite-50 dark:text-laterite-600 dark:active:bg-white/5"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-laterite-50" aria-hidden>
              <TrashIcon size={18} />
            </span>
            Delete field
          </button>
        </div>
      </Modal>

      <DeleteFieldDialog field={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}
