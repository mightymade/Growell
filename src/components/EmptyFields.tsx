import { useNavigate } from "react-router-dom";
import { PlusIcon } from "./icons";
import { t } from "../i18n";

/**
 * No fields yet: a small collage of crop photos in a circle, one line on
 * what to do, and the button that does it.
 */
export default function EmptyFields() {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col items-center rounded-card bg-white px-6 py-10 text-center ring-1 ring-line dark:bg-night-900 dark:ring-white/5">
      <div className="relative mb-6 h-36 w-36" aria-hidden>
        <span className="absolute inset-0 rounded-full bg-tint-mint" />
        <img src="/crops/maize.jpg" alt="" className="absolute left-2 top-4 h-16 w-16 rotate-[-8deg] rounded-thumb object-cover ring-4 ring-white dark:ring-night-900" />
        <img src="/crops/beans.jpg" alt="" className="absolute right-1 top-9 h-14 w-14 rotate-[6deg] rounded-2xl object-cover ring-4 ring-white dark:ring-night-900" />
        <img src="/crops/coffee.jpg" alt="" className="absolute bottom-2 left-1/2 h-14 w-14 -translate-x-1/2 rounded-2xl object-cover ring-4 ring-white dark:ring-night-900" />
      </div>
      <p className="font-display text-xl font-bold tracking-tight text-ink dark:text-parchment">{t("fields.noneYet")}</p>
      <p className="mt-2 max-w-xs text-base text-ink/70 dark:text-parchment/70">{t("fields.noneHint")}</p>
      <button
        onClick={() => navigate("/fields/new")}
        className="mt-6 inline-flex h-[52px] items-center gap-2 rounded-full bg-ink px-6 text-base font-semibold text-white active:bg-ink/85 dark:bg-growth-500 dark:text-night-950 dark:active:bg-growth-500/85"
      >
        <PlusIcon size={18} />
        {t("fields.addFirst")}
      </button>
    </div>
  );
}
