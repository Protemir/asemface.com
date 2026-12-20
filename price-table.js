// Таблица «сколько стоит ремонт» на главной. Одна функция для браузера (переключение языка)
// и для выкладки (tools/deploy.mjs вписывает русскую версию прямо в index.html — её видят поисковики).
import { estimate, TIERS } from "./estimate.js";

export const SAMPLES = [
  ["bedroom", { room: "bedroom", width: 3.3, length: 4.3, height: 2.7, windows: 1, doors: 1, condition: "bare" }],
  ["living", { room: "living", width: 4, length: 5, height: 2.7, windows: 2, doors: 1, condition: "needs_full" }],
  ["kitchen", { room: "kitchen", width: 3, length: 3, height: 2.6, windows: 1, doors: 1, condition: "needs_full" }],
  ["bathroom", { room: "bathroom", width: 1.7, length: 2.3, height: 2.6, windows: 0, doors: 1, condition: "bare" }],
  ["refresh", { room: "bedroom", width: 3, length: 4, height: 2.7, windows: 1, doors: 1, condition: "needs_cosmetic" }],
];

const KK_MONTHS = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
// «28 ноября 2026 г.» / «2026 ж. 28 қараша»; short — без года, месяц коротко (ru) / полностью (kk)
const KK_DAT = ["қаңтарға", "ақпанға", "наурызға", "сәуірге", "мамырға", "маусымға", "шілдеге", "тамызға", "қыркүйекке", "қазанға", "қарашаға", "желтоқсанға"];
export function fmtDate(d, lang, { year = true, short = false, dative = false } = {}) {
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) d = new Date(d + "T00:00:00"); // как местную дату, не UTC
  if (!(d instanceof Date)) d = new Date(d);
  if (isNaN(d)) return "";
  if (lang === "kk") return `${year ? `${d.getFullYear()}\u00a0ж. ` : ""}${d.getDate()}\u00a0${(dative ? KK_DAT : KK_MONTHS)[d.getMonth()]}`; // r42: «8 / қаңтарға» не рвётся
  return d.toLocaleDateString("ru-RU", year ? { day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: short ? "short" : "long" });
}

// «431 тыс. ₸», «1,41 млн ₸» — полная сумма в три колонки на телефоне не влезает
export function short(n, L) {
  const nb = " ";
  n = Math.round(n / 1000) * 1000; // 999 600 → «1 млн», а не «1000 тыс.»
  if (n >= 1e6) return `${(Math.round(n / 1e4) / 100).toLocaleString("ru-RU")}${nb}${L.mln}${nb}₸`;
  return `${Math.round(n / 1000)}${nb}${L.thou}${nb}₸`;
}

// city — какой город показать в таблице; разница с другим городом — строкой под ней
export function priceTableHTML(P, L, locale = "ru-RU", city = "astana") {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let astana = 0, almaty = 0;
  const rows = SAMPLES.map(([key, inp]) => {
    const cells = TIERS.map((tr) => {
      const a = estimate({ ...inp, city: "astana" }, tr, P), b = estimate({ ...inp, city: "almaty" }, tr, P);
      astana += a.total; almaty += b.total;
      // data-label — подпись уровня, когда на телефоне таблица раскладывается карточками
      return `<td data-label="${esc(L.tiers[tr])}">${short((city === "almaty" ? b : a).total, L)}</td>`;
    }).join("");
    return `<tr><th scope="row">${esc(L.ptRows[key])}</th>${cells}</tr>`;
  }).join("");
  const diff = astana ? Math.round(((almaty - astana) / astana) * 100) : 0;
  const other = city === "almaty" ? L.ptAstana(astana && almaty ? Math.round(((astana - almaty) / almaty) * 100) : 0) : L.ptAlmaty(diff);
  return `<h2>${esc(city === "almaty" ? L.ptTitleAlmaty : L.ptTitle)}</h2>
<p class="muted">${esc(L.ptSub)}</p>
<div class="seg pt-city" role="radiogroup" aria-label="${esc(L.aria?.city || "Город")}">${["astana", "almaty"].map((c) => `<button type="button" role="radio" data-city="${c}" aria-checked="${c === city}">${esc(L[c])}</button>`).join("")}</div>`
  + `
<div class="pt-wrap"><table class="pt">
<thead><tr><th scope="col">${esc(L.ptRoom)}</th>${TIERS.map((tr) => `<th scope="col">${esc(L.tiers[tr])}</th>`).join("")}</tr></thead>
<tbody>${rows}</tbody></table></div>
<p class="muted small">${esc(other)} ${esc(L.pricesChecked(P.checked ? fmtDate(P.checked, /^kk/.test(locale) ? "kk" : "ru") : ""))}</p>`;
}

// Пример сметы на главной: 5 самых крупных материалов с товарами и ссылками на Kaspi + итоги
export function sampleHTML(P, L) {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const money = (n) => `${Math.round(n).toLocaleString("ru-RU").replace(/\s/g, " ")} ₸`;
  const unit = (m) => (m.packWord ? `${L.units[m.packWord] || m.packWord} ${m.packLabel}` : L.units[m.unit] || m.unit || "");
  const [, inp] = SAMPLES[0];
  const r = estimate({ ...inp, city: "astana" }, "mid", P);
  const top = [...r.materials].sort((a, b) => b.sum - a.sum).slice(0, 5);
  const rows = top.map((m) => `<li><span><b>${esc(L.mat[m.id] || m.name)}</b><br>${m.url ? `<a href="${esc(m.url)}" target="_blank" rel="noopener nofollow">${esc(m.product)}</a>` : esc(m.product)}<br><span class="q">${String(m.qty).replace(".", ",")} ${esc(unit(m))} × ${money(m.price)}</span></span><span class="s">${money(m.sum)}</span></li>`).join("");
  const extras = r.extras.reduce((a, e) => a + e.sum, 0);
  return `<h2>${esc(L.sampleTitle)}</h2>
<p class="muted">${esc(L.sampleSub)}</p>
<ul class="lines">${rows}</ul>
<p class="muted small">${esc(L.sampleMore(r.materials.length - top.length))}</p>
<div class="sample-sum"><span>${esc(L.materials)}</span><b>${money(r.matSum)}</b><span>${esc(L.labor)}</span><b>${money(r.laborSum)}</b><span>${esc(L.extras)}</span><b>${money(extras)}</b><i class="sep"></i><span class="tot">${esc(L.total)}</span><b class="tot">${money(r.total)}</b></div>`;
}

// Вопросы-ответы: <details> работают без скриптов
export function faqHTML(L) {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  return `<h2>${esc(L.faqTitle)}</h2>` + L.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("");
}

// Разметка FAQPage для поисковиков (только при выкладке, по-русски)
export function faqJsonLd(L) {
  return JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: L.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }).replace(/</g, "\\u003c"); // «<» в тексте не должен закрыть <script>
}
