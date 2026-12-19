import { INITIAL_RUBRICS } from '../../data/seedData.ts';
import type { ContentPack } from './types.ts';

export const TDE_11_CONTENT_PACK: ContentPack = {
  packId: 'tr-tde-11',
  packVersion: '1.0.0',
  subject: 'Türk Dili ve Edebiyatı',
  gradeLevels: ['11. Sınıf'],
  description: '11. Sınıf Türk Dili ve Edebiyatı yerleşik rubrik paketi',
  rubrics: INITIAL_RUBRICS.filter((r) => r.gradeLevel === '11. Sınıf'),
};
