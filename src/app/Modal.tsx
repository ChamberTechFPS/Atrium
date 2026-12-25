import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * A dialog that is open for as long as it is rendered. Closing it returns focus to whatever
 * opened it. An element marked data-autofocus gets focus first.
 */
export function Modal({
  title,
  className,
  close,
  children,
}: {
  title: string;
  className?: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    element.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={className}
      aria-labelledby={heading}
      onClose={close}
    >
      <button aria-label="Close" className="close" onClick={close}>
        <X />
      </button>
      <h2 id={heading} className={className && "utilityHeading"}>
        {title}
      </h2>
      {children}
    </dialog>
  );
}
