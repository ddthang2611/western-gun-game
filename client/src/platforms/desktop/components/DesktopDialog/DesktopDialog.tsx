import React, { createContext, useContext, useEffect, useId, useRef } from "react";
import "./DesktopDialog.scss";

export type DesktopDialogSize = "medium" | "large";

const DialogTitleContext = createContext<string | undefined>(undefined);

export interface DesktopDialogProps {
  isOpen?: boolean;
  size?: DesktopDialogSize;
  onClose?: () => void;
  children: React.ReactNode;
}

export interface DialogHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  extra?: React.ReactNode;
}

export const ModalPlayerName: React.FC<{ name: string }> = ({ name }) => (
  <span className="ui-modal__player-name">{name}</span>
);

export interface DialogBodyProps {
  className?: string;
  children: React.ReactNode;
}

export interface DialogFooterProps {
  hint?: React.ReactNode;
  children: React.ReactNode;
}

const DialogHeader: React.FC<DialogHeaderProps> = ({
  title,
  subtitle,
  extra,
}) => {
  const titleId = useContext(DialogTitleContext);

  return (
    <div className="ui-modal__header">
      <div>
        <h3 id={titleId} className="ui-modal__title">
          {title}
        </h3>
        {subtitle && <div className="ui-modal__subtitle">{subtitle}</div>}
      </div>
      {extra && <div>{extra}</div>}
    </div>
  );
};

const DialogBody: React.FC<DialogBodyProps> = ({
  className = "",
  children,
}) => <div className={`ui-modal__body ${className}`.trim()}>{children}</div>;

const DialogFooter: React.FC<DialogFooterProps> = ({ hint, children }) => (
  <div className="ui-modal__footer">
    {hint && <div className="ui-modal__hint">{hint}</div>}
    <div className="ui-modal__actions">{children}</div>
  </div>
);

type DesktopDialogComponent = React.FC<DesktopDialogProps> & {
  Header: React.FC<DialogHeaderProps>;
  Body: React.FC<DialogBodyProps>;
  Footer: React.FC<DialogFooterProps>;
};

export const DesktopDialog: DesktopDialogComponent = ({
  isOpen = true,
  size = "medium",
  onClose,
  children,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <DialogTitleContext.Provider value={titleId}>
      <dialog
        ref={dialogRef}
        className="ui-modal"
        role="dialog"
        aria-modal="true"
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
        <div className={`ui-modal__dialog ui-modal__dialog--${size}`}>
          {children}
        </div>
      </dialog>
    </DialogTitleContext.Provider>
  );
};

DesktopDialog.Header = DialogHeader;
DesktopDialog.Body = DialogBody;
DesktopDialog.Footer = DialogFooter;

export { DesktopDialog as Modal };
