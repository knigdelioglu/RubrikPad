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
      className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
      data-testid="quick-observation-note-backdrop"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-observation-modal-title"
        data-testid="quick-observation-note-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white border border-slate-300 rounded-2xl shadow-xl overflow-hidden"
      >
        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono-num text-xs font-bold px-2 py-0.5 rounded-md bg-blue-900 text-white shrink-0">
              #{student.studentNumber}
            </span>
            <h3
              id="quick-observation-modal-title"
              data-testid="quick-observation-modal-student-name"
              className="text-sm font-bold text-white truncate"
            >
              {student.fullName}
            </h3>
            {lowScoreReminder?.shouldRemind && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-400/20 text-amber-200 font-mono-num text-[11px] font-bold shrink-0">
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
            className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          {evaluation?.groupNote && (
            <div className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="truncate">{evaluation.groupNote}</span>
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
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-900 text-white border-blue-950 shadow-2xs'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-white hover:border-blue-900'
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
              placeholder="Not"
              className="w-full p-3 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900 text-slate-900"
            />
            <span className="absolute bottom-2 right-2.5 font-mono-num text-[10px] text-slate-400 pointer-events-none">
              {noteText.length}/{MAX_NOTE_LENGTH}
            </span>
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
            <div>
              {hasContent && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Temizle"
                  data-testid="clear-quick-observation-note-btn"
                  className="w-8 h-8 rounded-xl text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer transition-colors"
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
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer transition-colors"
              >
                İptal
              </button>
              <button
                type="submit"
                data-testid="save-quick-observation-note-btn"
                className="px-4 py-2 rounded-xl bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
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
