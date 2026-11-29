import * as React from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

const DialogRoot = ({ children }: { children: React.ReactNode }) => <>{children}</>;

function DialogOverlay({ className, onClick }: { className?: string; onClick?: () => void }) {
  return <div className={cn("fixed inset-0 z-50 bg-navy-deep/55 backdrop-blur-[2px]", className)} onClick={onClick} />;
}

function DialogContent({
  className,
  children,
  onClose,
  title,
}: {
  className?: string;
  children: React.ReactNode;
  onClose?: () => void;
  title?: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <DialogOverlay onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "relative z-10 w-full max-w-lg rounded-2xl border border-border bg-white p-6 shadow-2xl",
          className,
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          {title ? <h2 className="text-xl font-semibold text-navy">{title}</h2> : <span />}
          {onClose && (
            <button type="button" className="rounded-lg p-1.5 text-muted hover:bg-cream hover:text-navy" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

export { DialogRoot as Dialog, DialogContent, DialogOverlay, Check };
