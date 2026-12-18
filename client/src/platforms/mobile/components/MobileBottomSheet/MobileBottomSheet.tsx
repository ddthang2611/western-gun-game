import React, { createContext, useContext, useEffect, useId, useRef } from "react";
import "./MobileBottomSheet.scss";

const SheetTitleContext = createContext<string | undefined>(undefined);

export interface MobileBottomSheetProps {
  isOpen?: boolean;
  variant?: "sheet" | "center" | "peek";
  onClose?: () => void;
  children: React.ReactNode;
}

export interface SheetHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  extra?: React.ReactNode;
}

export interface SheetBodyProps {
  className?: string;
  children: React.ReactNode;
}

export interface SheetFooterProps {
  hint?: React.ReactNode;
  children: React.ReactNode;
}

export const SheetPlayerName: React.FC<{ name: string }> = ({ name }) => (
  <span className="mobile-sheet__player-name">{name}</span>
);

const SheetHeader: React.FC<SheetHeaderProps> = ({
  title,
  subtitle,
  extra,
}) => {
  const titleId = useContext(SheetTitleContext);
  return (
    <div className="mobile-sheet__header">
      <div className="mobile-sheet__header-main">
        <h3 id={titleId} className="mobile-sheet__title">
          {title}
        </h3>
        {subtitle && <div className="mobile-sheet__subtitle">{subtitle}</div>}
      </div>
      {extra && <div className="mobile-sheet__header-extra">{extra}</div>}
    </div>
  );
};

const SheetBody: React.FC<SheetBodyProps> = ({ className = "", children }) => (
  <div className={`mobile-sheet__body ${className}`.trim()}>{children}</div>
);

const SheetFooter: React.FC<SheetFooterProps> = ({ hint, children }) => (
  <div className="mobile-sheet__footer">
    {hint && <div className="mobile-sheet__hint">{hint}</div>}
    <div className="mobile-sheet__actions">{children}</div>
  </div>
);

type MobileBottomSheetComponent = React.FC<MobileBottomSheetProps> & {
  Header: React.FC<SheetHeaderProps>;
  Body: React.FC<SheetBodyProps>;
  Footer: React.FC<SheetFooterProps>;
};

export const MobileBottomSheet: MobileBottomSheetComponent = ({
  isOpen = true,
  variant = "sheet",
  onClose,
  children,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    // Peek stays non-modal so the table remains visible and usable
    const wantsModal = variant !== "peek";
    if (isOpen) {
      if (dialog.open && dialog.matches(":modal") !== wantsModal) {
        dialog.close();
      }
      if (!dialog.open) {
        if (wantsModal) {
          dialog.showModal();
        } else {
          dialog.show();
        }
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, variant]);

  if (!isOpen) return null;

  return (
    <SheetTitleContext.Provider value={titleId}>
      <dialog
        ref={dialogRef}
        className={`mobile-sheet mobile-sheet--${variant}`}
        aria-labelledby={titleId}
        onCancel={(e) => {
          e.preventDefault();
          onClose?.();
        }}
        onClick={(e) => {
          if (onClose && e.target === dialogRef.current) {
            onClose();
          }
        }}
      >
        <div className="mobile-sheet__panel">
          {variant === "sheet" && (
            <div className="mobile-sheet__handle" aria-hidden="true" />
          )}
          {children}
        </div>
      </dialog>
    </SheetTitleContext.Provider>
  );
};

MobileBottomSheet.Header = SheetHeader;
MobileBottomSheet.Body = SheetBody;
MobileBottomSheet.Footer = SheetFooter;
