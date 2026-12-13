import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import "./ImageZoomOverlay.scss";

export interface ImageZoomOverlayProps {
  isOpen: boolean;
  src?: string;
  alt?: string;
  title?: string;
  portalTarget?: Element | null;
  onClose: () => void;
}

export const ImageZoomOverlay: React.FC<ImageZoomOverlayProps> = ({
  isOpen,
  src,
  alt,
  title,
  portalTarget,
  onClose,
}) => {
  const [isMagnified, setIsMagnified] = useState(false);
  const lastTapAtRef = React.useRef(0);

  useEffect(() => {
    if (!isOpen) {
      setIsMagnified(false);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !src || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className="ui-image-zoom"
      role="dialog"
      aria-modal="true"
      aria-label={alt || title || "Card preview"}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <button
        type="button"
        className="ui-image-zoom__close"
        onClick={onClose}
        aria-label="Close"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>

      <div
        className="ui-image-zoom__stage"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        <img
          src={src}
          alt={alt || title || ""}
          draggable={false}
          onDoubleClick={() => setIsMagnified((prev) => !prev)}
          onPointerUp={(e) => {
            if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
            const now = Date.now();
            if (now - lastTapAtRef.current < 300) {
              setIsMagnified((prev) => !prev);
              lastTapAtRef.current = 0;
            } else {
              lastTapAtRef.current = now;
            }
          }}
          className={`ui-image-zoom__img${
            isMagnified ? " ui-image-zoom__img--magnified" : ""
          }`}
        />
      </div>
    </div>,
    portalTarget || document.body
  );
};
