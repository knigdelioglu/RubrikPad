import type { Classroom, Rubric } from '../types.ts';

export const STANDARD_GRADE_LEVELS: string[] = [
  '9. Sınıf',
  '10. Sınıf',
  '11. Sınıf',
  '12. Sınıf',
  '5. Sınıf',
  '6. Sınıf',
  '7. Sınıf',
  '8. Sınıf',
  'Genel',
];

export const STANDARD_SUBJECTS: string[] = [
  'Türk Dili ve Edebiyatı',
  'Türkçe',
  'Matematik',
  'Tarih',
  'Coğrafya',
  'Felsefe',
  'Fizik',
  'Kimya',
  'Biyoloji',
  'Yabancı Dil',
  'Fen Bilimleri',
  'Sosyal Bilgiler',
  'Genel Değerlendirme',
];

export const DEFAULT_GRADE_LEVEL = '11. Sınıf';
export const DEFAULT_SUBJECT = 'Türk Dili ve Edebiyatı';

export interface RubricCourseAssociation {
  rubricId: string;
  gradeLevel: string;
  subject: string;
  tags: string[];
}

export function normalizeTurkishText(value?: string | null): string {
  if (!value || typeof value !== 'string') return '';
  return value.trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
}

export function normalizeGradeLevel(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = normalizeTurkishText(raw);
  if (!cleaned) return '';
  if (
    cleaned === 'genel' ||
    cleaned === 'tümü' ||
    cleaned === 'tumu' ||
    cleaned === 'tüm sınıflar'
  ) {
    return 'Genel';
  }
  const gradeMatch = cleaned.match(/\b(5|6|7|8|9|10|11|12)\b/);
  if (gradeMatch) return `${gradeMatch[1]}. Sınıf`;
  return raw.trim();
}

export function normalizeSubjectName(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = normalizeTurkishText(raw);
  if (!cleaned) return '';
  if (
    cleaned === 'türk dili ve edebiyatı' ||
    cleaned === 'turk dili ve edebiyati' ||
    cleaned === 'türk dili edebiyatı' ||
    cleaned === 'edebiyat' ||
    cleaned === 'tde'
  ) return 'Türk Dili ve Edebiyatı';
  if (cleaned === 'türkçe' || cleaned === 'turkce') return 'Türkçe';
  if (cleaned === 'matematik') return 'Matematik';
  if (cleaned === 'tarih') return 'Tarih';
  if (cleaned === 'coğrafya' || cleaned === 'cografya') return 'Coğrafya';
  if (cleaned === 'felsefe') return 'Felsefe';
  if (cleaned === 'fizik') return 'Fizik';
  if (cleaned === 'kimya') return 'Kimya';
  if (cleaned === 'biyoloji') return 'Biyoloji';
  if (cleaned === 'fen bilimleri') return 'Fen Bilimleri';
  if (cleaned === 'sosyal bilgiler') return 'Sosyal Bilgiler';
  if (cleaned === 'yabancı dil' || cleaned === 'ingilizce') return 'Yabancı Dil';
  if (cleaned === 'genel değerlendirme' || cleaned === 'genel' || cleaned === 'genel ders') {
    return 'Genel Değerlendirme';
  }
  return raw.trim();
}

/** Reads grade level strictly from the rubric's own metadata. */
export function getEffectiveRubricGradeLevel(rubric: Rubric): string {
  return normalizeGradeLevel(rubric.gradeLevel) || 'Genel';
}

/** Reads subject strictly from the rubric's own metadata. */
export function getEffectiveRubricSubject(rubric: Rubric): string {
  return normalizeSubjectName(rubric.subject) || 'Genel Değerlendirme';
}

export function getRubricAssociation(rubric: Rubric): RubricCourseAssociation {
  return {
    rubricId: rubric.id,
    gradeLevel: getEffectiveRubricGradeLevel(rubric),
    subject: getEffectiveRubricSubject(rubric),
    tags: Array.isArray(rubric.tags) ? rubric.tags : [],
  };
}

/**
 * Assigns normalized grade level and subject to a rubric with zero ID-based locks.
 */
export function assignCourseToRubric(
  rubric: Rubric,
  gradeLevel?: string | null,
  subject?: string | null
): Rubric {
  return {
    ...rubric,
    gradeLevel: normalizeGradeLevel(gradeLevel ?? rubric.gradeLevel) || DEFAULT_GRADE_LEVEL,
    subject: normalizeSubjectName(subject ?? rubric.subject) || DEFAULT_SUBJECT,
  };
}

/**
 * Creates a completely independent user-owned copy of any rubric template,
 * stripping pack metadata and template flags so it can be freely edited and used for any class/subject.
 */
export function cloneRubricAsIndependentUserTemplate(
  rubric: Rubric,
  overrides: { id: string; title?: string; createdAt?: string; gradeLevel?: string; subject?: string }
): Rubric {
  const cleanedTags = (rubric.tags || []).filter(
    (t) => !t.startsWith('pack:') && t !== 'all-grades'
  );
  const copy: Rubric = {
    ...JSON.parse(JSON.stringify(rubric)),
    id: overrides.id,
    title: overrides.title ?? rubric.title,
    gradeLevel: normalizeGradeLevel(overrides.gradeLevel ?? rubric.gradeLevel) || getEffectiveRubricGradeLevel(rubric),
    subject: normalizeSubjectName(overrides.subject ?? rubric.subject) || getEffectiveRubricSubject(rubric),
    createdAt: overrides.createdAt ?? new Date().toISOString().slice(0, 10),
    isTemplate: false,
    tags: cleanedTags,
  };
  delete copy.packId;
  delete copy.packVersion;
  return copy;
}

/**
 * Pure metadata-driven filter: matches subject and either exact grade level
 * or `'Genel'` / `'all-grades'` tagged templates. Zero hardcoded rubric ID checks.
 */
export function doesRubricMatchGradeAndSubject(
  rubric: Rubric,
  selectedGradeLevel?: string | null,
  selectedSubject?: string | null
): boolean {
  const targetGrade = normalizeGradeLevel(selectedGradeLevel);
  const targetSubject = normalizeSubjectName(selectedSubject);
  if (!targetGrade || !targetSubject) return false;

  const rubricGrade = getEffectiveRubricGradeLevel(rubric);
  const rubricSubject = getEffectiveRubricSubject(rubric);

  if (normalizeTurkishText(rubricSubject) !== normalizeTurkishText(targetSubject)) {
    return false;
  }

  const appliesToAllGrades =
    rubricGrade === 'Genel' || Boolean(rubric.tags?.includes('all-grades'));
  return appliesToAllGrades || rubricGrade === targetGrade;
}

export function getRubricsByGradeAndSubject(
  rubrics: Rubric[],
  gradeLevel?: string | null,
  subject?: string | null
): Rubric[] {
  return rubrics.filter((r) => doesRubricMatchGradeAndSubject(r, gradeLevel, subject));
}

export function getRubricsForClassrooms(
  rubrics: Rubric[],
  selectedClassrooms: Classroom[]
): Rubric[] {
  if (!selectedClassrooms || selectedClassrooms.length === 0) return [];
  return rubrics.filter((rubric) =>
    selectedClassrooms.every((cls) =>
      doesRubricMatchGradeAndSubject(rubric, cls.gradeLevel, cls.subject)
    )
  );
}

export interface CurriculumGroupSummary {
  gradeLevel: string;
  subject: string;
  rubricCount: number;
  rubricIds: string[];
}

export function summarizeRubricCatalogByGradeAndSubject(
  rubrics: Rubric[]
): CurriculumGroupSummary[] {
  const map = new Map<string, CurriculumGroupSummary>();
  for (const r of rubrics) {
    const gradeLevel = getEffectiveRubricGradeLevel(r);
    const subject = getEffectiveRubricSubject(r);
    const key = `${gradeLevel}___${subject}`;
    const existing = map.get(key);
    if (existing) {
      existing.rubricCount += 1;
      existing.rubricIds.push(r.id);
    } else {
      map.set(key, { gradeLevel, subject, rubricCount: 1, rubricIds: [r.id] });
    }
  }
  return Array.from(map.values());
}

export const RubrikService = {
  STANDARD_GRADE_LEVELS,
  STANDARD_SUBJECTS,
  DEFAULT_GRADE_LEVEL,
  DEFAULT_SUBJECT,
  normalizeGradeLevel,
  normalizeSubjectName,
  getEffectiveRubricGradeLevel,
  getEffectiveRubricSubject,
  getRubricAssociation,
  assignCourseToRubric,
  cloneRubricAsIndependentUserTemplate,
  doesRubricMatchGradeAndSubject,
  getRubricsByGradeAndSubject,
  filterRubricsForSelection: getRubricsByGradeAndSubject,
  getRubricsForClassrooms,
  summarizeRubricCatalogByGradeAndSubject,
} as const;
