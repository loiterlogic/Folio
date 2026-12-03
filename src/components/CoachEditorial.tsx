import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { useBackHandler } from '../utils/backButton';

/** The linework is ornamental; the meaningful labels are all outside the SVG. */
export function CoachBookplate() {
  return (
    <svg className="coach-bookplate" viewBox="0 0 132 116" fill="none" aria-hidden="true" focusable="false">
      <g stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 28c18-7 36-5 47 4v70c-13-9-30-10-47-4V28Z" fill="var(--coach-art-paper)" />
        <path d="M68 32c13-9 31-11 49-4v70c-17-6-36-5-49 4V32Z" fill="var(--coach-art-paper)" />
        <path d="M14 38v66c19-6 40-4 54 4 15-8 36-10 56-4V38M30 80c11-2 20-1 30 3m17-2c11-4 21-5 31-3m-78 9c11-2 20-1 30 3m17-2c11-4 21-5 31-3" opacity=".65" />
        <path d="M77 46c11-4 21-5 31-3m-31 11c11-4 21-5 31-3m-31 11c11-4 21-5 31-3m-31 11c6-2 13-4 19-4" />
        <path d="m94 25 15-17v25l-7-5-8 5V25Z" fill="var(--coach-art-accent)" stroke="none" />
      </g>
      <text x="29" y="68" fill="currentColor" fontFamily="var(--font-display)" fontSize="35" fontStyle="italic">Aa</text>
      <path d="M10 11v12m-6-6h12m109-5v8m-4-4h8" stroke="var(--coach-art-accent)" strokeLinecap="round" />
    </svg>
  );
}

interface CoachEmptyProps {
  chapter: '02' | '03';
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
  detail?: ReactNode;
}

export function CoachEmpty({ chapter, title, description, actionLabel, onAction, detail }: CoachEmptyProps) {
  return (
    <section className="coach-panel coach-empty">
      <span className="coach-empty-number" aria-hidden="true">{chapter}</span>
      <div className="coach-empty-content">
        <h2 className="coach-section-title">{title}</h2>
        {detail}
        <p className="coach-body-muted">{description}</p>
        <button type="button" className="coach-button coach-button--primary" onClick={onAction}>
          {actionLabel}<ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

interface CoachDialogProps {
  label: string;
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
}

export function CoachDialog({ label, title, description, onClose, children }: CoachDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  // Android back closes this dialog before it can leave the page.
  useBackHandler(true, () => {
    onClose();
    return true;
  });

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      className="coach-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <header className="coach-dialog-heading">
        <div>
          <h2 className="coach-section-title">{title}</h2>
          <p className="coach-body-muted">{description}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={`关闭${label}`} className="coach-button coach-button--icon">
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className="coach-dialog-body">{children}</div>
    </dialog>
  );
}
