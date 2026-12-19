/**
 * Pure UI-layer text compaction helpers.
 *
 * Keeps underlying domain/storage/PDF strings untouched for full backward
 * compatibility while guaranteeing every rendered UI text node stays strictly
 * within the <= 3 word comprehension budget.
 */

export const MAX_UI_WORDS = 3;

const SUBJECT_SHORT_LABELS: Record<string, string> = {
  'Türk Dili ve Edebiyatı': 'Edebiyat',
  'Matematik': 'Matematik',
  'Fizik': 'Fizik',
  'Kimya': 'Kimya',
  'Biyoloji': 'Biyoloji',
  'Tarih': 'Tarih',
  'Coğrafya': 'Coğrafya',
  'Felsefe': 'Felsefe',
  'İngilizce': 'İngilizce',
  'Din Kültürü ve Ahlak Bilgisi': 'Din Kültürü',
  'Beden Eğitimi ve Spor': 'Beden Eğitimi',
  'Görsel Sanatlar': 'Görsel Sanatlar',
};

const RUBRIC_TITLE_SHORT_LABELS: Record<string, string> = {
  'İletişim Engelleri — Grup Draması': 'İletişim Draması',
  'Edebî Eser Okuma ve Sunum': 'Edebî Sunum',
  'Bilgilendirici ve Düşünsel Kitap Okuma ve Sunum': 'Bilgilendirici Sunum',
  'Dinleme / İzleme Rubriği (TYMM TDE1.1 – TDE1.4)': 'Dinleme Sınavı',
  'Kitap Okuma ve Sunum Değerlendirmesi': 'Kitap Sunumu',
  'Hazırlıklı Konuşma ve Sözlü Anlatım Değerlendirmesi': 'Hazırlıklı Konuşma',
  'Türk Dünyası Konuşma': 'Türk Dünyası',
  'Müze İzlenim Yazısı': 'Müze Yazısı',
  'Kemal Tahir Mülakat': 'Kemal Tahir',
};

const CRITERION_TITLE_SHORT_LABELS: Record<string, string> = {
  // İletişim Engelleri
  'Konu, amaç ve iletişim engeliyle uyum': 'Konu Uyumu',
  'İçeriğin doğruluğu ve çözümün gösterilmesi': 'İçerik ve Çözüm',
  'Planlama ve hazırlık': 'Planlama Hazırlık',
  'Canlandırma becerisi ve dramatik akış': 'Dramatik Akış',
  'Sözü, Türkçeyi ve beden dilini etkili kullanma': 'Dil ve Beden',
  'Grupla uyum ve izleyiciyle iletişim': 'Grup ve İzleyici',
  // E-posta
  'Türkçenin doğru kullanımı': 'Doğru Türkçe',
  'Gerekli durumlarda öznel ve nesnel ifadelere yer verme': 'Öznel-Nesnel',
  'Başlık ve hitap kullanımı': 'Başlık ve Hitap',
  // Türk Dünyası Konuşma
  'Söz varlığını etkili ve güzel kullanma': 'Söz Varlığı',
  'Beden dili ve sesle anlam oluşturma': 'Ses ve Beden',
  'Zamanı ve mekânı konuşmaya uygun şekilde yönetme': 'Zaman ve Mekân',
  'Seyircinin ilgisini çekme': 'Seyirci İlgisi',
  // Müze & Diyalog
  'Öznel ve nesnel ifadelere yer verme': 'Öznel-Nesnel',
  'Görsellerden yararlanma': 'Görsel Kullanımı',
  // Kemal Tahir Mülakat
  'Düşünceyi geliştirme yollarından yararlanma': 'Düşünce Geliştirme',
  'Anlatım ilkelerine (akıcılık, duruluk vb.) uygunluk': 'Anlatım İlkeleri',
  'Beden dilinin kullanımı': 'Beden Dili',
  'Mekânı etkili kullanma': 'Mekân Kullanımı',
  // Tiyatro
  'Grupla uyum içinde çalışma': 'Grup Uyumu',
  'Sözü ve beden dilini etkili kullanma': 'Söz ve Beden',
  // Afiş
  'Görsel/işitsel ögelerin seçimi': 'Görsel Seçimi',
  // Edebî Eser Okuma ve Sunum
  'Eserin temel anlamını doğru ve konuya uygun aktarma': 'Temel Anlam',
  'Türe uygun edebî yapı, dil ve anlatımı çözümleme': 'Edebî Çözümleme',
  'Yorumlama ve eleştirel değerlendirme': 'Eleştirel Yorum',
  'Yorumları eserden örneklerle destekleme': 'Örnek Desteği',
  // Bilgilendirici Kitap
  'Konuyu ve temel düşünceyi doğru ve konuya uygun aktarma': 'Temel Düşünce',
  'Temel bilgileri, kavramları ve düşünceler arası ilişkileri açıklama': 'Kavram İlişkileri',
  'Eleştirel değerlendirme ve çıkarımda bulunma': 'Eleştirel Çıkarım',
  'Bilgileri ve yorumları kitaptan örneklerle destekleme': 'Kitaptan Örnek',
  // Ortak Konuşma
  'Konuşmayı planlama, düzenleme ve konu bütünlüğü': 'Planlama Bütünlük',
  'Türkçeyi doğru kullanma ve uygun söz varlığı': 'Doğru Türkçe',
  'Açık, anlaşılır ve akıcı konuşma': 'Akıcı Konuşma',
  'Ses, telaffuz, vurgu ve tonlama': 'Ses ve Vurgu',
  'Dinleyiciyle etkili iletişim': 'Dinleyici İletişimi',
  'Süreyi uygun kullanma': 'Süre Yönetimi',
  // Dinleme / İzleme
  'Etkin Dinleme ve Süreci Yönetme (TDE1.1)': 'Etkin Dinleme',
  'Metin İçi Bilgiyi Yakalama ve Kanıtlama (TDE1.2)': 'Bilgi Kanıtlama',
  'Anlam Oluşturma, Çıkarım ve Çözümleme (TDE1.2–TDE1.3)': 'Anlam Çıkarımı',
  'Gerekçeli Değerlendirme ve Akran Katkısı (TDE1.4)': 'Gerekçeli Katkı',
  // Legacy Book Presentation
  'Türkçeyi doğru, açık ve akıcı kullanma': 'Akıcı Türkçe',
  'Ses kullanımı ve dinleyiciyle iletişim': 'Ses ve İletişim',
  'Sunumu düzenleme ve süreyi yönetme': 'Düzen ve Süre',
  'Eserin içeriğini ve temel iletisini kavrama': 'İçerik Kavrama',
  'Edebi yapıyı ve anlatım unsurlarını çözümleme': 'Edebî Çözümleme',
  'Eleştirel yorum ve kişisel değerlendirme': 'Eleştirel Yorum',
  'Yorumları metinsel kanıt ve karşılaştırmalarla destekleme': 'Metinsel Kanıt',
  'Türkçeyi doğru, akıcı ve etkili kullanma': 'Akıcı Türkçe',
  'Ses, beden dili ve dinleyiciyle iletişim': 'Ses ve İletişim',
  'Sunumu planlama ve içeriği düzenleme': 'Sunum Planı',
  'Sunum süresini etkili kullanma': 'Süre Yönetimi',
};

const LEVEL_SHORT_LABELS: Record<string, string> = {
  'Gözlenmedi (0)': 'Yok',
  'Gözlenmedi': 'Yok',
  'Destek Gerekli': 'Başlangıç',
  'Geliştirilmeli / Kısmi': 'Kısmi',
  'İyi / Yeterli': 'İyi',
  'Çok İyi / Tam Başarı': 'Çok İyi',
  'Örnek Düzey': 'Örnek',
};

const CATEGORY_SHORT_LABELS: Record<string, string> = {
  '1. Kitap İçeriği (70 Puan)': 'Kitap İçeriği',
  '2. Ortak Konuşma Değerlendirmesi (100 Puan)': 'Ortak Konuşma',
  'Ortak Konuşma Değerlendirmesi': 'Ortak Konuşma',
  'Sözlü ve Sözsüz İletişim': 'Sözlü İletişim',
  'Sözlü Anlatım ve Sunum': 'Sözlü Sunum',
  'Sözlü Anlatım ve İletişim': 'Sözlü İletişim',
  'Eseri Anlama ve Çözümleme': 'Eser Çözümleme',
  'Eleştirel Yorum ve Kanıt': 'Yorum Kanıt',
  'İçeriği ve Düşünce Yapısını Kavrama': 'İçerik Kavrama',
  'Eleştirel Değerlendirme ve Kanıtlama': 'Eleştirel Kanıt',
  'Sunum Düzeni ve Zaman': 'Düzen Zaman',
  'İçerik ve Kurgulama': 'İçerik Kurgu',
  'İçerik ve Amaç': 'İçerik Amaç',
  'İçerik ve Çözüm': 'İçerik Çözüm',
  'Dil ve Anlatım': 'Dil Anlatım',
  'Dil ve Üslup': 'Dil Üslup',
  'Süreç ve Hazırlık': 'Hazırlık',
  'Sunum ve İletişim': 'Sunum İletişim',
  'Grup ve İş Birliği': 'İş Birliği',
  'Dinleme / İzleme': 'Dinleme',
};

const TRAILING_CONJUNCTIONS = new Set(['ve', 'veya', 'ile', 'ya', 'da', 'de']);

/**
 * Counts space-separated words (tokens that contain at least one letter or digit).
 * Pure punctuation separators like "·", "—", "/" between spaces are stripped first
 * so that we measure real readable words accurately.
 */
export function countUiWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  const tokens = cleaned
    .split(/\s+/)
    .filter((token) => /[\p{L}\p{N}]/u.test(token));
  return tokens.length;
}

/**
 * Also counts raw whitespace-separated tokens (strictest interpretation).
 */
export function countRawTokens(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

/**
 * Clamps any arbitrary dynamic string to at most `maxWords` space-separated words
 * (strictly removing standalone punctuation separators like "·", "—", "|", "/").
 */
export function compactToMaxWords(
  text: string | null | undefined,
  maxWords = MAX_UI_WORDS
): string {
  if (!text) return '';
  const cleaned = text
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[·—–|/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const words = cleaned
    .split(/\s+/)
    .filter((token) => /[\p{L}\p{N}]/u.test(token));
  if (words.length <= maxWords) return words.join(' ');
  const sliced = words.slice(0, maxWords);
  while (
    sliced.length > 1 &&
    TRAILING_CONJUNCTIONS.has(sliced[sliced.length - 1].toLocaleLowerCase('tr-TR'))
  ) {
    sliced.pop();
  }
  return sliced.join(' ');
}

export function formatSubjectLabel(subject: string | null | undefined): string {
  if (!subject) return '';
  const trimmed = subject.trim();
  if (SUBJECT_SHORT_LABELS[trimmed]) return SUBJECT_SHORT_LABELS[trimmed];
  return compactToMaxWords(trimmed, 2);
}

export function formatRubricTitle(title: string | null | undefined): string {
  if (!title) return '';
  const trimmed = title.trim();
  if (RUBRIC_TITLE_SHORT_LABELS[trimmed]) {
    return RUBRIC_TITLE_SHORT_LABELS[trimmed];
  }
  return compactToMaxWords(trimmed, 3);
}

export function formatCriterionTitle(title: string | null | undefined): string {
  if (!title) return '';
  const trimmed = title.trim();
  if (CRITERION_TITLE_SHORT_LABELS[trimmed]) {
    return CRITERION_TITLE_SHORT_LABELS[trimmed];
  }
  return compactToMaxWords(trimmed, 3);
}

export function formatLevelLabel(label: string | null | undefined): string {
  if (!label) return '';
  const trimmed = label.trim();
  if (LEVEL_SHORT_LABELS[trimmed]) return LEVEL_SHORT_LABELS[trimmed];
  return compactToMaxWords(trimmed, 2);
}

export function formatCategoryLabel(category: string | null | undefined): string {
  if (!category) return '';
  const trimmed = category.trim();
  if (CATEGORY_SHORT_LABELS[trimmed]) return CATEGORY_SHORT_LABELS[trimmed];
  return compactToMaxWords(trimmed, 2);
}

export function formatSessionTitle(title: string | null | undefined): string {
  if (!title) return '';
  const trimmed = title.trim();
  if (RUBRIC_TITLE_SHORT_LABELS[trimmed]) {
    return RUBRIC_TITLE_SHORT_LABELS[trimmed];
  }
  return compactToMaxWords(trimmed, 3);
}

export function formatStudentShortName(fullName: string | null | undefined): string {
  if (!fullName) return '';
  return compactToMaxWords(fullName, 3);
}

export function formatCompactError(error: string | null | undefined, fallback = 'Hata'): string {
  if (!error) return fallback;
  return compactToMaxWords(error, 3) || fallback;
}

export function formatGroupName(name: string | null | undefined): string {
  if (!name) return 'Grup';
  const trimmed = name.trim();
  if (trimmed === 'Grup 1: Çalışma Ekibi') return 'Grup 1';
  return compactToMaxWords(trimmed, 3) || 'Grup';
}
