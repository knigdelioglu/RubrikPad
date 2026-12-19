import React, { useState, useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Check,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  Student,
  StudentEvaluation,
} from '../../types.ts';
import { QUICK_OBSERVATION_TAGS } from '../../data/seedData.ts';
import {
  MAX_NOTE_LENGTH,
  sanitizeObservationText,
  type ConsecutiveLowScoreReminder,
} from '../../domain/index.ts';
import {
  compactToMaxWords,
  formatStudentShortName,
} from '../../utils/compactUiText.ts';

interface QuickObservationNoteModalProps {
  student: Student;
  sessionTitle: string;
  sessionDate: string;
  evaluation?: StudentEvaluation;
  lowScoreReminder?: ConsecutiveLowScoreReminder;
  onSave: (studentId: string, note: string, tags: string[]) => void;
  onClose: () => void;
}

export const QuickObservationNoteModal: React.FC<
  QuickObservationNoteModalProps
> = ({
  student,
  evaluation,
  lowScoreReminder,
  onSave,
  onClose,
}) => {
  const [noteText, setNoteText] = useState<string>(evaluation?.note || '');
  const [selectedTags, setSelectedTags] = useState<string[]>(
    (evaluation?.tags || []).map((tag) =>
      tag === 'Yaratıcı Çözüm' ? 'Çözüm Odaklı' : tag
    )
  );
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setNoteText(evaluation?.note || '');
    setSelectedTags(
      (evaluation?.tags || []).map((tag) =>
        tag === 'Yaratıcı Çözüm' ? 'Çözüm Odaklı' : tag
      )
    );
  }, [student.id, evaluation]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const len = textareaRef.current.value.length;
        textareaRef.current.setSelectionRange(len, len);
      }
    }, 30);
    return () => clearTimeout(timer);
  }, [student.id]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleToggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleClear = () => {
    setNoteText('');
    setSelectedTags([]);
    textareaRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeObservationText(noteText, MAX_NOTE_LENGTH);
    onSave(student.id, cleaned, selectedTags);
    onClose();
  };

  const hasContent = noteText.trim().length > 0 || selectedTags.length > 0;

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#1A1714]/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
      data-testid="quick-observation-note-backdrop"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-observation-modal-title"
        data-testid="quick-observation-note-modal"
        onClick={(e) => e.stopPropagation()}
        className="folio-modal w-full max-w-md overflow-hidden"
      >
        <div className="px-4 py-3.5 bg-[var(--ink-primary)] text-[var(--paper-sheet)] flex items-center justify-between gap-2 border-b-2 border-[var(--accent-stamp)]">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="font-mono-num text-xs font-semibold text-[var(--accent-stamp)] shrink-0">
              #{student.studentNumber}
            </span>
            <h3
              id="quick-observation-modal-title"
              data-testid="quick-observation-modal-student-name"
              className="font-display text-base font-semibold truncate"
            >
              {formatStudentShortName(student.fullName)}
            </h3>
            {lowScoreReminder?.shouldRemind && (
              <span className="inline-flex items-center gap-1 font-mono-num text-[11px] font-semibold text-[var(--accent-ochre)] shrink-0">
                <AlertTriangle className="w-3 h-3" />
                {lowScoreReminder.consecutiveCount}×
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            data-testid="close-quick-observation-modal-btn"
            className="p-1 rounded-[3px] opacity-75 hover:opacity-100 transition-opacity cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
          {evaluation?.groupNote && (
            <div className="folio-inset px-3 py-2 text-xs text-[var(--ink-secondary)] flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
              <span className="truncate">
                {compactToMaxWords(evaluation.groupNote, 3)}
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {QUICK_OBSERVATION_TAGS.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleToggleTag(tag)}
                  data-testid={`quick-modal-tag-${tag}`}
                  className={`px-2.5 py-1 rounded-[3px] text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)]'
                      : 'bg-transparent text-[var(--ink-secondary)] border-[var(--ink-rule)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <label htmlFor="quick-obs-modal-textarea" className="sr-only">
              Not
            </label>
            <textarea
              id="quick-obs-modal-textarea"
              ref={textareaRef}
              rows={3}
              maxLength={MAX_NOTE_LENGTH}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  const cleaned = sanitizeObservationText(
                    noteText,
                    MAX_NOTE_LENGTH
                  );
                  onSave(student.id, cleaned, selectedTags);
                  onClose();
                }
              }}
              data-testid="quick-observation-note-textarea"
              placeholder="Gözlem notu yazın..."
              className="ink-input w-full p-3 text-xs"
            />
            <span className="absolute bottom-2 right-2.5 font-mono-num text-[10px] text-[var(--ink-muted)] pointer-events-none">
              {noteText.length}/{MAX_NOTE_LENGTH}
            </span>
          </div>

          <div className="pt-3 border-t border-[var(--ink-rule)] flex items-center justify-between gap-2">
            <div>
              {hasContent && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Temizle"
                  data-testid="clear-quick-observation-note-btn"
                  className="w-8 h-8 rounded-[4px] text-[var(--accent-carmine)] hover:bg-[var(--accent-carmine-soft)] flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                data-testid="cancel-quick-observation-note-btn"
                className="ink-btn-secondary px-3.5 py-2 text-xs font-semibold cursor-pointer"
              >
                İptal
              </button>
              <button
                type="submit"
                data-testid="save-quick-observation-note-btn"
                className="ink-btn-stamp px-4 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Kaydet</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
