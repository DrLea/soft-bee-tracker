import { useEffect, useState, type FormEvent } from 'react';

import type { StartLiveTrackerInput, TrackerProject } from '../shared/tracker';
import content from '../ui/content.json';
import { DialogFooter, DialogForm, DialogShell } from './dialog-shell';

interface StartTrackerDialogProps {
  isBusy: boolean;
  loadProjects: () => Promise<TrackerProject[]>;
  onClose: () => void;
  onStart: (input: StartLiveTrackerInput) => Promise<boolean>;
}

export function StartTrackerDialog({ isBusy, loadProjects, onClose, onStart }: StartTrackerDialogProps) {
  const [projects, setProjects] = useState<TrackerProject[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [projectId, setProjectId] = useState('');
  const [description, setDescription] = useState('');
  const [projectError, setProjectError] = useState<string | null>(null);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;

    void loadProjects()
      .then((next) => {
        if (!isCurrent) {
          return;
        }

        setProjects(next);
        setIsLoadingProjects(false);
      })
      .catch((error: Error) => {
        if (!isCurrent) {
          return;
        }

        setProjectsError(error.message);
        setIsLoadingProjects(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [loadProjects]);

  function handleProjectChange(event: React.ChangeEvent<HTMLSelectElement>) {
    setProjectId(event.target.value);
    setProjectError(null);
  }

  function handleDescriptionChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    setDescription(event.target.value);
    setDescriptionError(null);
  }

  function handleCancelClick() {
    if (!isBusy) {
      onClose();
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    let isValid = true;

    if (!projectId) {
      setProjectError(content.startDialog.projectRequired);
      isValid = false;
    }

    if (description.length > 500) {
      setDescriptionError(content.startDialog.descriptionTooLong);
      isValid = false;
    }

    if (!isValid) {
      return;
    }

    const didStart = await onStart({
      projectId,
      description: description.trim() || null
    });

    if (didStart) {
      onClose();
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    void handleSubmit(event);
  }

  const projectPlaceholder = isLoadingProjects
    ? content.projectSelect.loading
    : projects.length === 0
      ? content.projectSelect.empty
      : content.projectSelect.placeholder;

  return (
    <DialogShell title={content.startDialog.title} description={content.startDialog.description} isBusy={isBusy} onClose={onClose}>
      <DialogForm onSubmit={handleFormSubmit}>
        <label className='field'>
          <span>{content.startDialog.projectLabel}</span>
          <select value={projectId} disabled={isBusy || isLoadingProjects || Boolean(projectsError)} aria-invalid={Boolean(projectError)} onChange={handleProjectChange}>
            <option value=''>{projectPlaceholder}</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
          {projectsError ? <span className='field-error'>{projectsError}</span> : null}
          {projectError ? <span className='field-error'>{projectError}</span> : null}
        </label>

        <label className='field'>
          <span>{content.startDialog.descriptionLabel}</span>
          <textarea
            rows={4}
            value={description}
            placeholder={content.startDialog.descriptionPlaceholder}
            disabled={isBusy}
            aria-invalid={Boolean(descriptionError)}
            onChange={handleDescriptionChange}
          />
          {descriptionError ? <span className='field-error'>{descriptionError}</span> : null}
        </label>

        <DialogFooter>
          <button type='button' className='dialog-secondary' disabled={isBusy} onClick={handleCancelClick}>
            {content.startDialog.cancelButton}
          </button>
          <button type='submit' className='dialog-primary' disabled={isBusy || projects.length === 0}>
            {isBusy ? content.startDialog.submittingButton : content.startDialog.submitButton}
          </button>
        </DialogFooter>
      </DialogForm>
    </DialogShell>
  );
}
