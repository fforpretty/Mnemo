import { useRef, type ReactNode } from "react";

type DialogBackdropProps = {
  children: ReactNode;
  onClose: () => void;
};

/**
 * Closes only when press and release both start on the backdrop.
 * Avoids dismissing when the user selects text inside the dialog and
 * releases the pointer outside.
 */
export function DialogBackdrop({ children, onClose }: DialogBackdropProps) {
  const pressedOnBackdropRef = useRef(false);

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onPointerDown={(event) => {
        pressedOnBackdropRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (
          event.target === event.currentTarget &&
          pressedOnBackdropRef.current
        ) {
          onClose();
        }
        pressedOnBackdropRef.current = false;
      }}
    >
      {children}
    </div>
  );
}
