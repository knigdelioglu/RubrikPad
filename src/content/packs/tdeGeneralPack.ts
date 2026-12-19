import { INITIAL_RUBRICS } from '../../data/seedData.ts';
import type { ContentPack } from './types.ts';

export const TDE_GENERAL_CONTENT_PACK: ContentPack = {
  packId: 'tr-tde-genel',
  packVersion: '1.0.0',
  subject: 'Türk Dili ve Edebiyatı',
  gradeLevels: ['9. Sınıf', '10. Sınıf', '11. Sınıf', '12. Sınıf', 'Genel'],
  description: 'Tüm sınıf düzeyleri için Türk Dili ve Edebiyatı kitap, konuşma ve dinleme rubrik paketi',
  rubrics: INITIAL_RUBRICS.filter((r) => !r.gradeLevel || r.gradeLevel === 'Genel'),
};
