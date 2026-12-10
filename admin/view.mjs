import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8');
const missing = 'غير متاحة';
const langs = { ar: 'العربية', en: 'English', de: 'Deutsch' };
export const states = {
  draft: 'مسودة',
  pending: 'بانتظار الاعتماد',
  approved: 'اعتماد مسجّل بانتظار الدمج',
  merged: 'مدمجة بانتظار التحقق',
  verified: 'منشورة ومتحقق منها علنًا',
  unavailable: missing,
};
const deployStates = {
  success: 'ناجح',
  failure: 'فشل',
  cancelled: 'أُلغي',
  timed_out: 'انتهت المهلة',
  action_required: 'يتطلب إجراءً',
  queued: 'في قائمة الانتظار',
  in_progress: 'قيد التنفيذ',
};

const escape = (value) =>
  String(value ?? missing).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
const bidi = (value) => '<bdi>' + escape(value) + '</bdi>';
const link = (url, name) =>
  url ? '<a href="' + escape(url) + '">' + escape(name) + '</a>' : missing;
const dateFormat = new Intl.DateTimeFormat('ar', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});
const date = (value) =>
  value
    ? '<time datetime="' +
      escape(value) +
      '">' +
      bidi(dateFormat.format(new Date(value))) +
      '</time>'
    : missing;
const badge = (status) =>
  '<span class="badge ' + status + '">' + states[status] + '</span>';

export function shell(title, nonce, owner = false) {
  return `<!doctype html><html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} | مدوّنة المعرفة</title><style nonce="${nonce}">${css}</style></head>
<body><a class="skip" href="#content">انتقل إلى المحتوى</a>
<header class="masthead"><div class="frame"><a class="brand" href="/">مدوّنة المعرفة</a>
${owner ? '<form method="post" action="/logout"><button class="secondary">تسجيل الخروج</button></form>' : ''}
</div></header><main id="content" class="frame">`;
}

export const end = '</main></body></html>';

export function message(title, content, nav = '') {
  return `<section class="notice"><h1>${escape(title)}</h1><p>${escape(content)}</p>${nav}</section>`;
}

export const login = () =>
  message(
    'لوحة الإدارة',
    'سجّل الدخول بحساب مالك المدوّنة لعرض المقالات وحالة نشرها.',
    '<a class="button" href="/login">تسجيل الدخول عبر GitHub</a>',
  );

export function filters(params) {
  return {
    q: (params.get('q') ?? '').trim().slice(0, 120),
    lang: Object.hasOwn(langs, params.get('lang')) ? params.get('lang') : '',
    status: Object.hasOwn(states, params.get('status'))
      ? params.get('status')
      : '',
  };
}

const searchable = (text) =>
  text.normalize('NFKC').toLocaleLowerCase().replace(/\p{M}/gu, '');

export function filtered(articles, { q, lang, status }) {
  const tokens = searchable(q).split(/\s+/u).filter(Boolean);
  return articles.filter(
    (article) =>
      (!lang || article.lang === lang) &&
      (!status || article.status === status) &&
      tokens.every((token) =>
        searchable(article.title + ' ' + (article.author ?? '')).includes(
          token,
        ),
      ),
  );
}

function options(values, selected) {
  return Object.entries(values)
    .map(
      ([id, name]) =>
        `<option value="${id}"${selected === id ? ' selected' : ''}>${escape(name)}</option>`,
    )
    .join('');
}

function warning(incomplete) {
  return incomplete
    ? '<p class="warning" role="status">تعذّر تحميل بعض سجلات GitHub. أعد المحاولة لتحديث القائمة.</p>'
    : '';
}

export function inventory(result, query) {
  const rows = filtered(result.articles, query);
  return `<section class="results">
<div class="intro"><h1>متابعة المقالات</h1><p>راجع المسودات وتتبّع الاعتماد والتحقق من النشر.</p></div>
<form class="filters" action="/" method="get" role="search">
<label>البحث<input type="search" dir="auto" maxlength="120" name="q" value="${escape(query.q)}" placeholder="العنوان أو المؤلف"></label>
<label>اللغة<select name="lang"><option value="">كل اللغات</option>${options(langs, query.lang)}</select></label>
<label>الحالة<select name="status"><option value="">كل الحالات</option>${options(states, query.status)}</select></label>
<button class="button">بحث</button></form>
${warning(result.incomplete)}
<div class="list-heading"><h2>المقالات والمسودات</h2><p>${new Intl.NumberFormat('ar').format(rows.length)} من ${new Intl.NumberFormat('ar').format(result.articles.length)}</p></div>
${
  rows.length
    ? `<ul class="articles">
${rows
  .map(
    (article) => `<li><article class="row"><div>
<h3><a href="/article?${escape(new URLSearchParams({ key: article.key }))}" lang="${article.lang}">${bidi(article.title)}</a></h3>
<p>${bidi(article.author)} <span aria-hidden="true">·</span> ${bidi(langs[article.lang])}</p>
</div><div class="row-meta">${badge(article.status)}
<p>حالة الاعتماد ${article.approval ? 'مسجّلة' : article.status === 'pending' ? 'قيد الانتظار' : missing}</p>
<p>آخر تعديل ${date(article.updatedAt)}</p></div></article></li>`,
  )
  .join('')}
</ul>`
    : '<p class="empty" role="status">لا توجد مقالات تطابق البحث الحالي.</p>'
}
</section>`;
}

function field(label, value) {
  return `<div><dt>${label}</dt><dd>${value}</dd></div>`;
}

export function details(article, incomplete) {
  const approval = article.approval;
  const revision = approval?.commit ?? article.sha;
  return `<div class="intro"><a class="back" href="/">العودة إلى المقالات</a>
<h1 lang="${article.lang}">${bidi(article.title)}</h1>
<p>${bidi(article.author)} <span aria-hidden="true">·</span> ${bidi(langs[article.lang])}</p>
${badge(article.status)}</div>
${warning(incomplete)}
<div class="detail-grid">
<section class="panel"><h2>المراجعة والاعتماد</h2><dl>
${field('آخر تعديل (UTC)', date(article.updatedAt))}
${field('نسخة المراجعة المثبّتة', '<code dir="ltr">' + escape(revision) + '</code><br>' + link(article.review, 'عرض المصدر داخل اللوحة') + ' · ' + link(article.githubRevision, 'فتح النسخة في GitHub'))}
${field('طلب السحب', link(article.pull, 'المراجعة في GitHub'))}
${field('سجل الاعتماد', link(article.ledger, 'سجل Git في النسخة المثبّتة'))}
${field('المُعتمِد', approval ? bidi(approval.editor) + ' · ' + bidi(approval.githubId) : missing)}
${field('وقت الاعتماد (UTC)', date(approval?.at))}
${field('تعليق الاعتماد', link(approval?.comment, 'فتح تعليق الاعتماد في GitHub'))}
</dl>${article.status === 'pending' ? '<p>بعد مراجعة هذه النسخة، أضف التعليق التالي من حسابك في طلب السحب على GitHub.</p><code dir="ltr">/publish ' + escape(revision) + '</code>' : ''}
</section>
<section class="panel"><h2>التحقق من النشر</h2><dl>
${field('حالة النشر', states[article.status])}
${field('تشغيل GitHub Pages', article.deployment ? link(article.deployment.url, deployStates[article.deployment.result] ?? 'عرض التشغيل') : missing)}
${field('الرابط العام المتحقق منه', link(article.publicUrl, 'فتح المقال المنشور'))}
</dl></section>
</div>`;
}
