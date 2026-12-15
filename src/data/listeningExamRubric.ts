import type { Rubric, RubricLevel } from '../types.ts';

export const LISTENING_EXAM_RUBRIC_ID = 'rub-tde-dinleme-izleme-sinavi';

function createListeningLevels(
  insufficient: string,
  needsImprovement: string,
  good: string,
  excellent: string
): RubricLevel[] {
  return [
    {
      level: 0,
      label: 'Yetersiz',
      points: 0,
      description: insufficient,
    },
    {
      level: 1,
      label: 'Geliştirilmeli / Kısmi',
      points: 10,
      description: needsImprovement,
    },
    {
      level: 2,
      label: 'İyi / Yeterli',
      points: 18,
      description: good,
    },
    {
      level: 3,
      label: 'Çok İyi / Tam Başarı',
      points: 25,
      description: excellent,
    },
  ];
}

export const LISTENING_EXAM_RUBRIC: Rubric = {
  id: LISTENING_EXAM_RUBRIC_ID,
  title: 'Dinleme / İzleme Rubriği (TYMM TDE1.1 – TDE1.4)',
  subject: 'Türk Dili ve Edebiyatı',
  gradeLevel: 'Genel',
  description:
    'TYMM TDE1.1 – TDE1.4 öğrenme çıktıları doğrultusunda etkin dinleme, metin içi bilgiyi yakalama ve kanıtlama, anlam oluşturma ve gerekçeli değerlendirme becerilerini 100 puan üzerinden değerlendirir.',
  maxLevelPoints: 25,
  createdAt: '2026-12-15',
  version: 5,
  scoringMode: 'standard_100',
  criteria: [
    {
      id: 'crit-dinleme-izleme-1',
      title: 'Etkin Dinleme ve Süreci Yönetme (TDE1.1)',
      category: 'Dinleme / İzleme',
      weight: 25,
      maxPoints: 25,
      required: true,
      levels: createListeningLevels(
        'Dinleme/izleme sürecine katılmaz, ortamda dikkat dağıtıcı davranış gösterir.',
        'Sık dikkati dağılır; sorunun veya akran cevabının bir bölümünü kaçırır, uyarıyla odaklanır.',
        'Genel olarak dikkatlidir; kısa süreli dikkat kaybı yaşasa da dinleme sürecine hızla geri döner.',
        'Metni veya konuşanı kesintisiz takip eder; soruyu ve akran yanıtlarını dikkatle dinler, iletişim engeli oluşturmaz.'
      ),
    },
    {
      id: 'crit-dinleme-izleme-2',
      title: 'Metin İçi Bilgiyi Yakalama ve Kanıtlama (TDE1.2)',
      category: 'Dinleme / İzleme',
      weight: 25,
      maxPoints: 25,
      required: true,
      levels: createListeningLevels(
        'Yanlış bilgi verir ya da soruyu tamamen cevapsız bırakır.',
        'Metinden kopuk, ezbere veya ön bilgiye dayalı genelgeçer ifadeler kullanır; metin bağı zayıftır.',
        'Temel bilgiyi doğru yakalar ancak metinden somut örnek veya kanıt gösterme düzeyi sınırlı kalır.',
        'Cevabını yalnızca genel kültürle değil, doğrudan dinlediği metindeki somut bilgi, kavram veya örnekle kanıtlar.'
      ),
    },
    {
      id: 'crit-dinleme-izleme-3',
      title: 'Anlam Oluşturma, Çıkarım ve Çözümleme (TDE1.2–TDE1.3)',
      category: 'Dinleme / İzleme',
      weight: 25,
      maxPoints: 25,
      required: true,
      levels: createListeningLevels(
        'Metnin iletisine yönelik anlamlı bir çıkarım veya çözümleme yapamaz.',
        'Yalnızca yüzeydeki tek bir bilgiyi tekrar eder; çıkarım, yorum veya ilişkilendirme aşamasına geçemez.',
        'Açık iletiyi doğru kavrar; örtük anlam veya derinleştirme için öğretmenin kısa ek sorusuna ihtiyaç duyar.',
        'Metindeki açık/örtük iletiyi, neden-sonuç veya kavram ilişkisini bütüncül ve tutarlı biçimde çözümler.'
      ),
    },
    {
      id: 'crit-dinleme-izleme-4',
      title: 'Gerekçeli Değerlendirme ve Akran Katkısı (TDE1.4)',
      category: 'Dinleme / İzleme',
      weight: 25,
      maxPoints: 25,
      required: true,
      levels: createListeningLevels(
        'Değerlendirme yapmaz, soruya veya akran yanıtına katkı sunmaz.',
        '"Haklı / güzel / katılıyorum" gibi gerekçesiz ve kalıp tepkilerle yetinir.',
        'Kendi görüşünü veya değerlendirmesini açıklar ancak gerekçelendirmesi yüzeysel ya da tek boyutlu kalır.',
        'Görüşünü (veya akranının cevabına yaptığı eki) metne dayalı tutarlı ve özgün bir gerekçeyle temellendirir.'
      ),
    },
  ],
};
