export const locales = ['ar', 'en', 'de'] as const;
export type Locale = (typeof locales)[number];
export const languageNames = { ar: 'العربية', en: 'English', de: 'Deutsch' };
export const site = {
  author: { ar: 'زهير الحمود', en: 'Zohir Alhammoud', de: 'Zohir Alhammoud' },
  title: {
    ar: 'دفتر المعرفة',
    en: 'The Knowledge Notebook',
    de: 'Das Wissensheft',
  },
  description: {
    ar: 'مساحة مستقلة للفلسفة والعلم وفهم الإنسان. مقالات وتأملات تبدأ بالسؤال، وتبقى مفتوحة للمراجعة.',
    en: 'An independent space for philosophy, science, and understanding ourselves. Essays and reflections that begin with questions and remain open to revision.',
    de: 'Ein unabhängiger Ort für Philosophie, Wissenschaft und das Verständnis des Menschen. Essays und Gedanken, die mit Fragen beginnen und offen für neue Erkenntnisse bleiben.',
  },
};
export const base = import.meta.env.BASE_URL.replace(/\/$/, '');
export const path = (value = '') => `${base}/${value.replace(/^\//, '')}`;
export const localePath = (lang: Locale, suffix = '') =>
  path(`${lang}/${suffix}`);
export const categoryNames = {
  philosophy: { ar: 'الفلسفة', en: 'Philosophy', de: 'Philosophie' },
  science: { ar: 'العلم والبحث', en: 'Science & research', de: 'Wissenschaft' },
  psychology: { ar: 'علم النفس', en: 'Psychology', de: 'Psychologie' },
  evolution: {
    ar: 'علم النفس التطوري',
    en: 'Evolutionary psychology',
    de: 'Evolutionäre Psychologie',
  },
  'critical-thinking': {
    ar: 'التفكير النقدي',
    en: 'Critical thinking',
    de: 'Kritisches Denken',
  },
  'human-behavior': {
    ar: 'السلوك الإنساني',
    en: 'Human behavior',
    de: 'Menschliches Verhalten',
  },
  reflections: {
    ar: 'تأملات شخصية',
    en: 'Personal reflections',
    de: 'Persönliche Gedanken',
  },
};
export type Category = keyof typeof categoryNames;
export function formatDate(date: Date, lang: Locale) {
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-u-ca-gregory' : lang, {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(date);
}
export const ui = {
  ar: {
    home: 'الرئيسية',
    archive: 'المقالات',
    categories: 'الموضوعات',
    tags: 'الوسوم',
    about: 'عن الدفتر',
    author: 'عن الكاتب',
    search: 'بحث',
    theme: 'الوضع الداكن',
    skip: 'انتقل إلى المحتوى',
    language: 'اللغة',
    eyebrow: 'مساحة للفكر، ومتّسع للسؤال',
    hero: 'نقرأ العالم،\nلنفهم الإنسان.',
    heroText:
      'في تقاطع الفلسفة والعلم والتجربة الإنسانية؛ رحلة هادئة نحو أسئلة أعمق، وأفكار أكثر وضوحًا.',
    explore: 'استكشف الموضوعات',
    readAbout: 'حكاية هذا الدفتر',
    latest: 'أحدث الكتابات',
    all: 'جميع المقالات',
    emptyTitle: 'كل فكرة تستحق أن تأخذ وقتها.',
    emptyText:
      'لم تُنشر مقالات في هذه اللغة بعد. ستجد هنا الكتابات بعد اكتمال مراجعتها التحريرية.',
    emptyLink: 'تعرّف إلى نهج الكتابة',
    noteTitle: 'السؤال الجيد بداية معرفة.',
    noteText:
      'هذا الدفتر مساحة للتفكير بصوت مكتوب. للتمييز بين ما نعرفه، وما نرجّحه، وما لا نزال نبحث عنه.',
    noteLabel: 'على هامش الدفتر',
    browse: 'مسارات للقراءة',
    browseText: 'أفكار متصلة، من زوايا مختلفة.',
    articles: 'مقال',
    read: 'اقرأ المقال',
    min: 'د قراءة',
    toc: 'في هذا المقال',
    references: 'المراجع العلمية',
    related: 'قراءات متصلة',
    updated: 'آخر تحديث',
    translations: 'ترجمات المقال',
    draft: 'مسودة محلية — لم تُعتمد للنشر',
    share: 'شارك المقال',
    copy: 'نسخ الرابط',
    copied: 'تم نسخ الرابط',
    copyError: 'تعذّر النسخ. انسخ الرابط من شريط العنوان.',
    searchDescription: 'ابحث في العناوين والنصوص والوسوم ضمن مقالات هذه اللغة.',
    searchLabel: 'كلمات البحث',
    searchPlaceholder: 'ما السؤال الذي يشغلك؟',
    searchHint: 'اكتب كلمة أو أكثر للبدء.',
    searchNone: 'لا توجد نتائج. جرّب كلمات أخرى أو تصنيفًا مختلفًا.',
    searchError: 'تعذّر تحميل البحث. أعد المحاولة أو تصفّح الأرشيف.',
    results: 'نتيجة',
    loading: 'جارٍ البحث…',
    allCategories: 'كل الموضوعات',
    noScript: 'يحتاج البحث إلى JavaScript. يمكنك تصفّح أرشيف المقالات بدونه.',
    archiveDescription:
      'مقالات ودراسات وتأملات؛ قراءة على مهل، وفكر قابل للمراجعة.',
    footer: 'فضول لا يكتفي بإجابة.',
    feed: 'تابع عبر RSS',
    top: 'العودة إلى الأعلى',
    back: 'العودة إلى المقالات',
    notFound: 'هذه الصفحة ليست في الدفتر.',
    notFoundText: 'ربما تغيّر الرابط، أو لم تُنشر الصفحة بعد.',
    homeLink: 'إلى الصفحة الرئيسية',
    authorBio:
      'كاتب ومطوّر برمجيات مهتم بتقاطع الفلسفة والعلم والتقنية، وبالأسئلة التي تساعدنا على فهم الإنسان.',
    authorIntro: 'أكتب كي أفهم، وأراجع كي أقترب.',
    authorText:
      'يجمع هذا الدفتر اهتماماتي في التفكير النقدي، وعلم النفس، والسلوك الإنساني. أتعامل مع الكتابة بوصفها طريقة لترتيب الأفكار وفتح الحوار، لا إعلانًا عن يقين نهائي.',
    authorArticles: 'كتابات الكاتب',
    aboutTitle: 'دفتر مفتوح على الأسئلة.',
    aboutIntro:
      'منصة شخصية مستقلة للكتابة المعرفية؛ تجمع بين دقة البحث وحرية التأمل.',
    principles: [
      'وضوح الفكرة قبل زخرفة العبارة',
      'العودة إلى المصادر، وذكر حدودها',
      'التمييز بين الدليل والتفسير والرأي',
      'المراجعة جزء من المعرفة',
    ],
    aboutText:
      'تلتقي هنا الفلسفة والعلوم وعلم النفس والتجربة الشخصية. الهدف ليس ملء الصفحة بالإجابات، بل منح السؤال حقّه، وعرض الحجة بما يسمح للقارئ بمناقشتها.',
    editorial: 'كيف تُنشر الكتابات؟',
    editorialText:
      'تبدأ كل كتابة بمسودة. تُراجع اللغة والحجج والمراجع قبل النشر، وتُراجع كل ترجمة بصورة مستقلة. وتُعاد مراجعة المقال عند تعديله.',
    privacy: 'قراءة هادئة وخصوصية بسيطة',
    privacyText:
      'لا يستخدم هذا الموقع تحليلات تتبّع أو إعلانات أو خطوطًا من خدمات خارجية. يُحفظ اختيار المظهر في متصفحك فقط. تستضيف GitHub Pages الملفات وقد تعالج بيانات الاتصال وفق سياسة خصوصيتها.',
    hostingPolicy: 'سياسة خصوصية GitHub',
  },
  en: {
    home: 'Home',
    archive: 'Articles',
    categories: 'Topics',
    tags: 'Tags',
    about: 'About the notebook',
    author: 'The author',
    search: 'Search',
    theme: 'Dark mode',
    skip: 'Skip to content',
    language: 'Language',
    eyebrow: 'Room for thought. Space for questions.',
    hero: 'Reading the world.\nUnderstanding ourselves.',
    heroText:
      'At the intersection of philosophy, science, and lived experience: a quiet pursuit of deeper questions and clearer ideas.',
    explore: 'Explore the topics',
    readAbout: 'The story of this notebook',
    latest: 'Recent writing',
    all: 'All articles',
    emptyTitle: 'Good ideas deserve time.',
    emptyText:
      'No articles have been published in this language yet. Writing will appear here after editorial review.',
    emptyLink: 'Discover the editorial approach',
    noteTitle: 'Knowledge begins with a better question.',
    noteText:
      'A place to think in writing. To distinguish what we know, what we suspect, and what we are still trying to understand.',
    noteLabel: 'A note in the margin',
    browse: 'Paths through the notebook',
    browseText: 'Connected ideas. Different perspectives.',
    articles: 'articles',
    read: 'Read article',
    min: 'min read',
    toc: 'On this page',
    references: 'Scientific references',
    related: 'Continue reading',
    updated: 'Updated',
    translations: 'Article translations',
    draft: 'Local draft — not approved for publication',
    share: 'Share this article',
    copy: 'Copy link',
    copied: 'Link copied',
    copyError: 'Could not copy. Copy the address from your browser.',
    searchDescription: 'Search titles, full text, and tags in this language.',
    searchLabel: 'Search terms',
    searchPlaceholder: 'What are you wondering about?',
    searchHint: 'Enter one or more words to begin.',
    searchNone: 'No results. Try different words or another category.',
    searchError: 'Search could not load. Try again or browse the archive.',
    results: 'results',
    loading: 'Searching…',
    allCategories: 'All topics',
    noScript:
      'Search requires JavaScript. You can browse the article archive without it.',
    archiveDescription:
      'Essays, research, and reflections. A place to read slowly and think again.',
    footer: 'Curiosity beyond the first answer.',
    feed: 'Subscribe via RSS',
    top: 'Back to top',
    back: 'Back to articles',
    notFound: 'This page is outside the notebook.',
    notFoundText:
      'The address may have changed, or this page is not published yet.',
    homeLink: 'Return home',
    authorBio:
      'A writer and software developer interested in philosophy, science, technology, and the questions that help us understand human beings.',
    authorIntro: 'Writing to understand. Revising to see further.',
    authorText:
      'This notebook brings together my interests in critical thinking, psychology, and human behavior. Writing is a way to organize ideas and open a conversation, with room to change my mind.',
    authorArticles: 'Writing by the author',
    aboutTitle: 'A notebook open to questions.',
    aboutIntro:
      'An independent personal publication, bringing careful research into conversation with reflective writing.',
    principles: [
      'Clarity before ornament',
      'Return to sources and acknowledge their limits',
      'Distinguish evidence, interpretation, and opinion',
      'Revision is part of knowledge',
    ],
    aboutText:
      'Philosophy, science, psychology, and personal experience meet here. The aim is to give questions the attention they deserve and to present arguments that readers can examine for themselves.',
    editorial: 'How does writing reach the page?',
    editorialText:
      'Every article begins as a draft. Language, arguments, and sources are reviewed before publication. Each translation is reviewed independently. Changes to an article require renewed review.',
    privacy: 'Quiet reading. Simple privacy.',
    privacyText:
      'This site uses no tracking analytics, advertising, or external font services. Your theme preference stays in your browser. GitHub Pages hosts the files and may process connection data under its privacy policy.',
    hostingPolicy: 'GitHub privacy policy',
  },
  de: {
    home: 'Startseite',
    archive: 'Artikel',
    categories: 'Themen',
    tags: 'Schlagwörter',
    about: 'Über das Wissensheft',
    author: 'Über den Autor',
    search: 'Suche',
    theme: 'Dunkler Modus',
    skip: 'Zum Inhalt springen',
    language: 'Sprache',
    eyebrow: 'Raum für Gedanken. Platz für Fragen.',
    hero: 'Die Welt lesen.\nDen Menschen verstehen.',
    heroText:
      'Wo Philosophie, Wissenschaft und persönliche Erfahrung zusammenkommen: eine ruhige Suche nach tieferen Fragen und klareren Gedanken.',
    explore: 'Themen entdecken',
    readAbout: 'Die Idee hinter dem Wissensheft',
    latest: 'Neue Beiträge',
    all: 'Alle Artikel',
    emptyTitle: 'Gute Gedanken brauchen Zeit.',
    emptyText:
      'In dieser Sprache sind noch keine Artikel veröffentlicht. Beiträge erscheinen nach der redaktionellen Prüfung.',
    emptyLink: 'Mehr über den redaktionellen Ansatz',
    noteTitle: 'Erkenntnis beginnt mit einer guten Frage.',
    noteText:
      'Ein Ort, um schreibend zu denken. Um zu unterscheiden, was wir wissen, was wir vermuten und was wir noch verstehen möchten.',
    noteLabel: 'Eine Randnotiz',
    browse: 'Wege durch das Wissensheft',
    browseText: 'Verbundene Ideen. Verschiedene Perspektiven.',
    articles: 'Artikel',
    read: 'Artikel lesen',
    min: 'Min. Lesezeit',
    toc: 'In diesem Artikel',
    references: 'Wissenschaftliche Quellen',
    related: 'Weiterlesen',
    updated: 'Aktualisiert',
    translations: 'Übersetzungen',
    draft: 'Lokaler Entwurf — nicht zur Veröffentlichung freigegeben',
    share: 'Artikel teilen',
    copy: 'Link kopieren',
    copied: 'Link kopiert',
    copyError:
      'Kopieren fehlgeschlagen. Kopieren Sie die Adresse aus dem Browser.',
    searchDescription:
      'Titel, Volltexte und Schlagwörter in dieser Sprache durchsuchen.',
    searchLabel: 'Suchbegriffe',
    searchPlaceholder: 'Welche Frage beschäftigt Sie?',
    searchHint: 'Geben Sie ein oder mehrere Wörter ein.',
    searchNone:
      'Keine Ergebnisse. Versuchen Sie andere Begriffe oder ein anderes Thema.',
    searchError:
      'Die Suche konnte nicht geladen werden. Versuchen Sie es erneut oder öffnen Sie das Archiv.',
    results: 'Ergebnisse',
    loading: 'Suche läuft…',
    allCategories: 'Alle Themen',
    noScript:
      'Die Suche benötigt JavaScript. Das Artikelarchiv funktioniert auch ohne JavaScript.',
    archiveDescription:
      'Essays, Forschung und Reflexionen. Langsam lesen und Gedanken neu prüfen.',
    footer: 'Neugier über die erste Antwort hinaus.',
    feed: 'Per RSS abonnieren',
    top: 'Nach oben',
    back: 'Zurück zu den Artikeln',
    notFound: 'Diese Seite steht nicht im Wissensheft.',
    notFoundText:
      'Die Adresse hat sich vielleicht geändert oder die Seite ist noch nicht veröffentlicht.',
    homeLink: 'Zur Startseite',
    authorBio:
      'Autor und Softwareentwickler mit Interesse an Philosophie, Wissenschaft, Technologie und den Fragen, die uns helfen, Menschen zu verstehen.',
    authorIntro: 'Schreiben, um zu verstehen. Überarbeiten, um weiterzudenken.',
    authorText:
      'Dieses Wissensheft verbindet meine Interessen an kritischem Denken, Psychologie und menschlichem Verhalten. Schreiben hilft mir, Gedanken zu ordnen und Gespräche zu eröffnen – mit der Bereitschaft, meine Sicht zu ändern.',
    authorArticles: 'Beiträge des Autors',
    aboutTitle: 'Ein Wissensheft voller Fragen.',
    aboutIntro:
      'Eine unabhängige persönliche Publikation, die sorgfältige Recherche und reflektierendes Schreiben verbindet.',
    principles: [
      'Klarheit vor Ausschmückung',
      'Quellen prüfen und ihre Grenzen benennen',
      'Belege, Deutungen und Meinungen unterscheiden',
      'Überarbeitung gehört zur Erkenntnis',
    ],
    aboutText:
      'Philosophie, Wissenschaft, Psychologie und persönliche Erfahrung treffen hier aufeinander. Fragen sollen den Raum erhalten, den sie verdienen. Argumente werden so dargestellt, dass Leserinnen und Leser sie selbst prüfen können.',
    editorial: 'Wie werden Beiträge veröffentlicht?',
    editorialText:
      'Jeder Beitrag beginnt als Entwurf. Sprache, Argumente und Quellen werden vor der Veröffentlichung geprüft. Jede Übersetzung wird unabhängig geprüft. Änderungen erfordern eine erneute Freigabe.',
    privacy: 'In Ruhe lesen. Einfacher Datenschutz.',
    privacyText:
      'Diese Website verwendet keine Tracking-Analyse, Werbung oder externen Schriftendienste. Die gewählte Darstellung bleibt in Ihrem Browser gespeichert. GitHub Pages stellt die Dateien bereit und kann Verbindungsdaten gemäß seiner Datenschutzerklärung verarbeiten.',
    hostingPolicy: 'Datenschutzerklärung von GitHub',
  },
};
