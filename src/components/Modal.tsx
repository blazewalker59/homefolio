import { useEffect, useRef } from "react";

/**
 * Accessible modal: labelled dialog, Esc to close, focus moved in and restored
 * on close, scrim click closes. Bottom sheet on small screens.
 */
export function Modal({
  label,
  onClose,
  children,
  wide = false,
}: {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>(
      "input, select, textarea, button, [href]",
    );
    first?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/35 sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`sheet-enter relative max-h-[92vh] w-full overflow-y-auto rounded-t-[1.6rem] border-2 border-[var(--line-strong)] bg-[var(--card)] p-5 shadow-[0_5px_0_var(--shadow-ink)] sm:rounded-[1.4rem] ${wide ? "sm:max-w-2xl" : "sm:max-w-lg"}`}
      >
        {children}
      </div>
    </div>
  );
}
