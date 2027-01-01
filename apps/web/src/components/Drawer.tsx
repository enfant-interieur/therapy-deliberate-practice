import { useEffect, type ReactNode } from "react";
import { useAccessibleDialog } from "../hooks/useAccessibleDialog";

type DrawerProps = {
  onClose: () => void;
  children: ReactNode;
  ariaLabel: string;
};

export const Drawer = ({ onClose, children, ariaLabel }: DrawerProps) => {
  const { dialogRef } = useAccessibleDialog<HTMLDialogElement>(true, onClose);
  useEffect(() => {
    const dialog = dialogRef.current;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    dialog?.showModal();
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
    };
  }, [dialogRef]);
  return (
    <dialog
      className="practice-drawer"
      id="practice-drawer"
      aria-label={ariaLabel}
      role="dialog"
      aria-modal="true"
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right) onClose();
      }}
    >
      {children}
    </dialog>
  );
};
