"use client";

import { useEffect, useId, useRef } from "react";

/** A native modal: the browser handles focus, Escape and the page behind it. Mount it to open it. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(440px,calc(100vw-32px))] rounded-lg border border-control bg-panel p-0 text-ink"
    >
      <div className="p-6">
        <h2 id={titleId} className="text-lg leading-snug font-medium text-balance">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
