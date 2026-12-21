import { DialogFooter, DialogShell } from './dialog-shell';

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  isBusy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({ title, description, confirmLabel, cancelLabel, isBusy, onConfirm, onClose }: ConfirmDialogProps) {
  function handleCancelClick() {
    if (!isBusy) {
      onClose();
    }
  }

  function handleConfirmClick() {
    onConfirm();
  }

  return (
    <DialogShell title={title} description={description} isBusy={isBusy} onClose={onClose}>
      <DialogFooter>
        <button type='button' className='dialog-secondary' disabled={isBusy} onClick={handleCancelClick}>
          {cancelLabel}
        </button>
        <button type='button' className='dialog-danger' disabled={isBusy} onClick={handleConfirmClick}>
          {confirmLabel}
        </button>
      </DialogFooter>
    </DialogShell>
  );
}
