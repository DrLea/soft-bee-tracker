import type { FormEvent, ReactNode } from 'react';

interface DialogShellProps {
  title: string;
  description: string;
  isBusy?: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function DialogShell({ title, description, isBusy = false, onClose, children }: DialogShellProps) {
  function handleBackdropClick() {
    if (!isBusy) {
      onClose();
    }
  }

  function handleDialogClick(event: React.MouseEvent<HTMLDivElement>) {
    event.stopPropagation();
  }

  return (
    <div className='dialog-backdrop' role='presentation' onClick={handleBackdropClick}>
      <div
        className='dialog'
        role='dialog'
        aria-modal='true'
        aria-labelledby='soft-bee-dialog-title'
        aria-describedby='soft-bee-dialog-description'
        onClick={handleDialogClick}
      >
        <header className='dialog-header'>
          <h2 id='soft-bee-dialog-title'>{title}</h2>
          <p id='soft-bee-dialog-description'>{description}</p>
        </header>
        {children}
      </div>
    </div>
  );
}

interface DialogFormProps {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}

export function DialogForm({ onSubmit, children }: DialogFormProps) {
  return (
    <form className='dialog-form' onSubmit={onSubmit} noValidate>
      {children}
    </form>
  );
}

interface DialogFooterProps {
  children: ReactNode;
}

export function DialogFooter({ children }: DialogFooterProps) {
  return <div className='dialog-footer'>{children}</div>;
}
