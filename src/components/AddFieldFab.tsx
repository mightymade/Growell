import { useLocation, useNavigate } from "react-router-dom";
import { PlusIcon } from "./icons";

/**
 * Phones: the round "Add field" button floating above the tab bar on Home
 * and Fields. Bigger screens use the button in the page header instead.
 */
export default function AddFieldFab({ show }: { show: boolean }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (!show || !(pathname === "/home" || pathname === "/fields")) return null;
  return (
    <button
      onClick={() => navigate("/fields/new")}
      aria-label="Add field"
      title="Add field"
      className="fixed right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-growth-600 text-white shadow-float active:bg-growth-700 dark:bg-growth-500 dark:text-night-950 dark:shadow-none md:hidden"
      style={{ bottom: "calc(var(--mtab) + var(--safe-bottom) + 16px)" }}
    >
      <PlusIcon size={24} />
    </button>
  );
}
