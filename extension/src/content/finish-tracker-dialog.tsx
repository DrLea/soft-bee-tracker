import { useEffect, useState, type FormEvent } from 'react';

import {
  clampFinishedMinutes,
  formatHoursMinutes,
  getLiveElapsedMinutes,
  isEntryDateOpen,
  parseHoursMinutes
} from '../lib/live-tracker';
import type { CreateTrackerInput, Tracker, TrackerProject } from '../shared/tracker';
import content from '../ui/content.json';
import { DialogFooter, DialogForm, DialogShell } from './dialog-shell';

interface FinishTrackerDialogProps {
  tracker: Tracker;
  isBusy: boolean;
  loadProjects: () => Promise<TrackerProject[]>;
  onClose: () => void;
  onFinish: (entry: CreateTrackerInput) => Promise<boolean>;
}

export function FinishTrackerDialog({ tracker, isBusy, loadProjects, onClose, onFinish }: FinishTrackerDialogProps) {
  const defaults = buildDefaults(tracker);
  const [projects, setProjects] = useState<TrackerProject[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [projectId, setProjectId] = useState(defaults.projectId);
  const [date, setDate] = useState(defaults.date);
  const [duration, setDuration] = useState(defaults.duration);
  const [description, setDescription] = useState(defaults.description);
  const [errors, setErrors] = useState<FormErrors>({});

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

  function handleCancelClick() {
    if (!isBusy) {
      onClose();
    }
  }

  function handleProjectChange(event: React.ChangeEvent<HTMLSelectElement>) {
    setProjectId(event.target.value);
  }

  function handleDateChange(event: React.ChangeEvent<HTMLInputElement>) {
    setDate(event.target.value);
  }

  function handleDurationChange(event: React.ChangeEvent<HTMLInputElement>) {
    setDuration(event.target.value);
  }

  function handleDescriptionChange(event: React.ChangeEvent<HTMLInputElement>) {
    setDescription(event.target.value);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: FormErrors = {};
    const durationMinutes = parseHoursMinutes(duration);

    if (!projectId) {
      nextErrors.projectId = content.finishDialog.projectRequired;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      nextErrors.date = content.finishDialog.invalidDate;
    } else if (!isEntryDateOpen(date, new Date())) {
      nextErrors.date = content.finishDialog.dateClosed;
    }

    if (Number.isNaN(durationMinutes)) {
      nextErrors.duration = content.finishDialog.invalidDuration;
    }

    if (description.length > 500) {
      nextErrors.description = content.finishDialog.descriptionTooLong;
    }

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0 || Number.isNaN(durationMinutes)) {
      return;
    }

    const didFinish = await onFinish({
      projectId,
      date,
      description: description.trim() || null,
      durationMinutes
    });

    if (didFinish) {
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
    <DialogShell title={content.finishDialog.title} description={content.finishDialog.description} isBusy={isBusy} onClose={onClose}>
      <DialogForm onSubmit={handleFormSubmit}>
        <label className='field'>
          <span>{content.finishDialog.projectLabel}</span>
          <select
            value={projectId}
            disabled={isBusy || isLoadingProjects || Boolean(projectsError)}
            aria-invalid={Boolean(errors.projectId)}
            onChange={handleProjectChange}
          >
            <option value=''>{projectPlaceholder}</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
          {projectsError ? <span className='field-error'>{projectsError}</span> : null}
          {errors.projectId ? <span className='field-error'>{errors.projectId}</span> : null}
        </label>

        <div className='field-row'>
          <label className='field'>
            <span>{content.finishDialog.dateLabel}</span>
            <input type='date' value={date} disabled={isBusy} aria-invalid={Boolean(errors.date)} onChange={handleDateChange} />
            {errors.date ? <span className='field-error'>{errors.date}</span> : null}
          </label>

          <label className='field'>
            <span>{content.finishDialog.durationLabel}</span>
            <input
              type='text'
              inputMode='numeric'
              placeholder='01:00'
              value={duration}
              disabled={isBusy}
              aria-invalid={Boolean(errors.duration)}
              onChange={handleDurationChange}
            />
            {errors.duration ? <span className='field-error'>{errors.duration}</span> : null}
          </label>
        </div>

        <label className='field'>
          <span>{content.finishDialog.descriptionLabel}</span>
          <input
            type='text'
            value={description}
            placeholder={content.finishDialog.descriptionPlaceholder}
            disabled={isBusy}
            aria-invalid={Boolean(errors.description)}
            onChange={handleDescriptionChange}
          />
          {errors.description ? <span className='field-error'>{errors.description}</span> : null}
        </label>

        <DialogFooter>
          <button type='button' className='dialog-secondary' disabled={isBusy} onClick={handleCancelClick}>
            {content.finishDialog.cancelButton}
          </button>
          <button type='submit' className='dialog-primary' disabled={isBusy || projects.length === 0}>
            {isBusy ? content.finishDialog.submittingButton : content.finishDialog.submitButton}
          </button>
        </DialogFooter>
      </DialogForm>
    </DialogShell>
  );
}

function buildDefaults(tracker: Tracker) {
  return {
    projectId: tracker.projectId,
    date: tracker.date,
    duration: formatHoursMinutes(clampFinishedMinutes(getLiveElapsedMinutes(tracker, new Date()))),
    description: tracker.description ?? ''
  };
}

interface FormErrors {
  projectId?: string;
  date?: string;
  duration?: string;
  description?: string;
}
