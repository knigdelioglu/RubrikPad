import type { Rubric } from '../../types.ts';

/**
 * Declarative, versioned curriculum content pack.
 * Adding a new subject or grade level only requires adding a data pack file
 * conforming to this interface — zero branching inside `rubricService.ts`.
 */
export interface ContentPack {
  packId: string;
  packVersion: string;
  subject: string;
  gradeLevels: string[];
  description?: string;
  rubrics: Rubric[];
}

export function materializeContentPackRubrics(pack: ContentPack): Rubric[] {
  const isAllGrades = pack.gradeLevels.includes('Genel') || pack.gradeLevels.length > 1;
  return pack.rubrics.map((rubric) => {
    const existingTags = Array.isArray(rubric.tags) ? rubric.tags : [];
    const nextTags = new Set(existingTags);
    nextTags.add(`pack:${pack.packId}`);
    if (isAllGrades && (!rubric.gradeLevel || rubric.gradeLevel === 'Genel')) {
      nextTags.add('all-grades');
    }
    return {
      ...rubric,
      gradeLevel: rubric.gradeLevel || (isAllGrades ? 'Genel' : pack.gradeLevels[0]),
      subject: rubric.subject || pack.subject,
      tags: Array.from(nextTags),
      packId: pack.packId,
      packVersion: pack.packVersion,
      isTemplate: true,
    };
  });
}
