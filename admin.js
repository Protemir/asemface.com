// админка (/admin.html): вынесено из страницы, чтобы строгий CSP не пускал встроенные скрипты (r44 №14)
// Страница только читает /api/admin. Ключ хранится в этом браузере, на сервер уходит заголовком.
const $ = (s) => document.querySelector(s);
// на asemface.com (GitHub Pages) API — воркер на workers.dev
const API = /(\.workers\.dev|^localhost|^127\.0\.0\.1)$/.test(location.hostname) ? "" : "https://remont-ai.protemir.workers.dev";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => (Math.round(+n || 0)).toLocaleString("ru-RU") + " ₸";
const pics = (n) => { const a = Math.abs(+n || 0) % 100, b = a % 10; return `${n} ${a > 10 && a < 20 ? "картинок" : b === 1 ? "картинка" : b >= 2 && b <= 4 ? "картинки" : "картинок"}`; };
// коды ошибок сервера — по-человечески
const why = (e) => ({ already: "уже обработано (обновите страницу)", busy: "этим устройством или платежом сейчас занят другой запрос — подождите пару секунд и обновите", refunded: "уже возвращено", refund_unknown: "Freedom Pay не ответил — проверьте в их кабинете", bad: "проверьте код устройства (10 знаков, например ABCDE-FGHJK) и число", forbidden: "неверный ключ", storage: "хранилище не отвечает — попробуйте через минуту", disabled: "выключено в настройках сервера", "Failed to fetch": "нет связи с сервером" }[e?.message] || e?.message || String(e));

// столбцы воронки по порядку шагов
const FUNNEL = [["ev_open", "Открыли"], ["ev_shared_open", "По ссылке"], ["ev_example_open", "Пример"], ["ev_vs_open", "Чем лучше ChatGPT"], ["ev_vs_check", "Проверить ответ ChatGPT"], ["ev_manual", "Без фото"], ["ev_photo", "Фото"], ["ev_photo_lost", "Фото не дошло"], ["analyze_ok", "Анализ"], ["render_ok", "Картинки"], ["free_out_site", "Упёрлись: сайт"], ["free_out_device", "Упёрлись: своя"], ["free_out_ip", "Упёрлись: адрес"], ["ev_style", "Стили"], ["ev_zoom_open", "Крупно"], ["ev_send_estimate", "Смета текстом"], ["ev_wa", "WhatsApp"], ["ev_quote_check", "Цена бригады"], ["ev_quote_lines", "Смета по строчкам"], ["ev_zhk_open", "Мой ЖК"], ["ev_shop_look", "Как на картинке"], ["ev_shop_look_go", "→ Kaspi"], ["ev_plan_check", "Приёмка этапа"], ["ev_master_link", "Ссылка мастера"], ["ev_master_qr", "QR мастера"], ["ev_master_open", "По ссылке мастера"], ["ev_grade_btn", "«Оценить» ремонт"], ["ev_have_on", "Ремонт есть"], ["ev_grade_go", "Посчитать слабые места"], ["ev_have_improve", "Улучшить"], ["ev_have_compare", "Сравнить"], ["ev_have_pick", "Выбрали вариант"], ["ev_have_view", "Вид картинки"], ["ev_have_design", "Дизайн: нарисовали"], ["ev_remind_ics", "Напомнить утром"], ["ev_budget_set", "Бюджет"], ["ev_budget_apply", "Бюджет: применили"], ["ev_video_make", "Ролик"], ["ev_video_share", "Ролик: поделились"], ["ev_video_save", "Ролик: скачали"], ["ev_fb_yes", "👍"], ["ev_fb_no", "👎"], ["ev_own_price", "Своя цена"], ["ev_csv", "Excel"], ["ev_share", "Карточка"], ["ev_flat_add", "+ комната"], ["lead_ok", "Заявки"],
  ["render_main", "Рисовал Google"], ["render_reserve", "Рисовала запасная"], ["render_free", "Картинки беспл."], ["render_paid", "Картинки платн."], ["ev_pay_open", "Окно оплаты"], ["pay_click_p3", "Нажали 3 шт"], ["pay_click_p10", "Нажали 10 шт"], ["ev_pay_card_open", "Открыли оплату картой"], ["ev_pay_card_back", "Вернулись с оплаты"], ["paid_p3", "Оплачено 3 шт"], ["paid_p10", "Оплачено 10 шт"], ["pay_fail", "Отказ карты"], ["paid_test_p3", "Тест 3 шт"], ["paid_test_p10", "Тест 10 шт"], ["grant", "Начислено"], ["ev_brand_on", "Мастер: включил"], ["ev_brand_contact", "Клиент → мастеру"], ["ev_pt_open", "Цены по комнатам"], ["ev_shop_open", "Товар Kaspi"], ["ev_plan_open", "План по дням"], ["ev_plan_date", "План: дата"], ["ev_plan_share", "План: отправили"], ["ev_plan_ics", "План: в календарь"], ["ev_diy_open", "Сделать самому"], ["ev_own_open", "Свои цены"]];
const COST = 0.07, RES_COST = 0.02; // $ за картинку Google (замер 23.12) и запасной модели — как PIC_COST и RES_COST в worker.js
// расход за дни (список счётчиков по дням), как в утреннем отчёте: платим за запуски Google — брошенные на полпути тоже; one — в среднем за картинку
const spent = (list) => { let c = 0, n = 0; for (const v of list) { const rm = v.render_main || 0, rs = v.render_reserve || 0, gb = Math.max(rm, (v.google_start || 0) - (v.google_fail || 0)); c += gb || rs ? gb * COST + rs * RES_COST : (v.render_ok || 0) * COST; n += rm + rs || v.render_ok || 0; } return { cost: c, one: n ? c / n : COST }; };

// r45 №5: во фрейме (чужая страница поверх кнопок админки) интерфейс не показываем и ключ не подставляем
let framed = true; try { framed = window.top !== window.self; } catch {}
if (framed) throw new Error("admin: во фрейме не работает");
$("main").hidden = false;
// ключ — только на эту вкладку (sessionStorage); на компьютере (localStorage) — лишь по галочке «запомнить»:
// он нужен сайту для тест-режима, но там, где ключ лежит бессрочно, его заберёт любая будущая дыра на asemface.com
const KEY = "remont:admin";
const keyDel = () => { try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); } catch {} };
const keySave = (k) => { try { sessionStorage.setItem(KEY, k); if ($("#remember").checked) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); } catch {} };
try { const lk = localStorage.getItem(KEY); $("#remember").checked = !!lk; $("#key").value = sessionStorage.getItem(KEY) || lk || ""; } catch {}
$("#remember").onchange = () => { const k = $("#key").value.trim(); if (k && $("#out").innerHTML) keySave(k); else if (!$("#remember").checked) { try { localStorage.removeItem(KEY); } catch {} } };
$("#f").onsubmit = (e) => { e.preventDefault(); load(); };
$("#logout").onclick = () => { $("#logout").hidden = true; keyDel(); $("#key").value = ""; $("#remember").checked = false; $("#out").innerHTML = ""; $("#msg").textContent = "Вышли — ключ с этого компьютера удалён"; };
if ($("#key").value) load();

async function load() {
  const key = $("#key").value.trim();
  if (!key) return;
  if (/[^\x21-\x7e]/.test(key)) { $("#msg").textContent = "Ключ — без пробелов и русских букв: проверьте раскладку"; return; }
  $("#msg").className = "muted"; $("#msg").textContent = "Загружаю…";
  try {
    const r = await fetch(API + "/api/admin", { headers: { "x-admin-key": key } });
    if (r.status === 403) { keyDel(); $("#logout").hidden = true; if ($("#out")) $("#out").innerHTML = ""; throw new Error("Неверный ключ (или с этого адреса сегодня было 20 неверных — тогда завтра или с другой сети)"); } // старый ключ не держим: сайт иначе показывал бы «без лимитов»
    if (!r.ok) throw new Error("Ошибка сервера " + r.status);
    const d = await r.json();
    keySave(key); $("#logout").hidden = false; // «Выйти» — только когда вошли (круг 71)
    render(d);
    $("#msg").textContent = `Обновлено ${new Date().toLocaleString("ru-RU")}`;
    fetch(API + "/api/health").then((x) => x.json()).then((h) => { $("#ai").textContent = h.ai === "out" ? "Картинки AI сегодня: квота исчерпана (сброс в 05:00 по Астане)" : "Картинки AI сегодня: доступны"; }).catch(() => {});
  } catch (e) {
    $("#msg").className = "err"; $("#msg").textContent = e.message;
  }
}

// CSV для Excel: «;» как разделитель и BOM, чтобы кириллица открылась без перекодировки
let lastData = null;
function render(d) {
  lastData = d;
  // stats: { "2026-11-28:ev_open": 3, ... } → по дням
  const days = {};
  for (const [k, v] of Object.entries(d.stats || {})) {
    const [day, name] = [k.slice(0, 10), k.slice(11)];
    (days[day] ||= {})[name] = v;
  }
  const dayRows = Object.keys(days).sort().reverse().map((day) =>
    `<tr><td>${esc(day)}</td>${FUNNEL.map(([k]) => `<td class="n">${days[day][k] || ""}</td>`).join("")}</tr>`).join("");
  const tot = {};
  for (const v of Object.values(days)) for (const [k, n] of Object.entries(v)) tot[k] = (tot[k] || 0) + n;
  const opens = tot.ev_open || 0;
  const totalRow = dayRows ? `<tr class="tot"><td><b>Всего</b></td>${FUNNEL.map(([k]) => `<td class="n"><b>${tot[k] || ""}</b>${opens && tot[k] && k !== "ev_open" ? `<br><span class="muted">${Math.round((tot[k] / opens) * 100)}%</span>` : ""}</td>`).join("")}</tr>` : "";
  const errs = Object.entries(tot).filter(([k]) => k.startsWith("err_")).sort((a, b) => b[1] - a[1]);
  const errHtml = errs.length ? `<h2>Ошибки у посетителей</h2><div class="wrap"><table><tbody>${errs.map(([k, n]) => `<tr><td class="wrap-text">${esc(k.slice(4))}</td><td class="n">${n}</td></tr>`).join("")}</tbody></table></div>` : "";
  // «Плохо получилось? Вернём картинку» (15.12): причины — по ним правим промпт
  const BADN = { bad_windows: "Окна или двери не на месте", bad_choice: "Не то, что выбрали", bad_ugly: "Некрасиво", bad_other: "Другое", bad_limit: "Хотели вернуть сверх лимита (не вернули)" };
  const bads = Object.entries(tot).filter(([k]) => k in BADN).sort((a, b) => b[1] - a[1]);
  const badHtml = bads.length ? `<h2>Жалобы на купленные картинки</h2><p class="muted">Кнопка «Плохо получилось» под купленной картинкой возвращает её на баланс сама: 1 на 3 купленные, последняя, 2 часа.</p><div class="wrap"><table><tbody>${bads.map(([k, n]) => `<tr><td>${esc(BADN[k])}</td><td class="n">${n}</td></tr>`).join("")}</tbody></table></div>` : "";
  const SRCN = { direct: "Напрямую / мессенджер без ссылки", site: "Со своего сайта (статьи, цены)", google: "Google", yandex: "Яндекс", bing: "Bing", instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", telegram: "Telegram", whatsapp: "WhatsApp", vk: "VK", youtube: "YouTube", "2gis": "2ГИС", kaspi: "Kaspi", krisha: "Krisha.kz", mail: "Mail.ru", chatgpt: "ChatGPT", other: "Другие сайты", tags_more: "Прочие метки (сверх 20 в день)" };
  const srcs = Object.entries(tot).filter(([k]) => k.startsWith("src_")).sort((a, b) => b[1] - a[1]), srcAll = srcs.reduce((a, [, n]) => a + n, 0);
  const srcHtml = srcs.length ? `<h2>Откуда приходят</h2><p class="muted">Заходы за период. Своя метка — добавьте к ссылке <code>?s=ig</code>, <code>?s=qr</code> и т. п. (латиница, до 16 знаков).</p><div class="wrap"><table><tbody>${srcs.map(([k, n]) => { const id = k.slice(4); return `<tr><td>${esc(SRCN[id] || (id.startsWith("t_") ? "метка " + id.slice(2) : id))}</td><td class="n">${n}</td><td class="n muted">${Math.round((n / srcAll) * 100)}%</td></tr>`; }).join("")}</tbody></table></div>` : "";
  // реклама и источники: сколько пришло, что сделали и во что обошлись нам картинки
  const by = {}; for (const [k, n] of Object.entries(tot)) { const m = k.match(/^by_(.+):([a-z]+)$/); if (m) (by[m[1]] ||= {})[m[2]] = n; }
  const oneAll = spent(Object.values(days)).one;
  const byRows = Object.entries(by).sort((a, b) => (b[1].pic || 0) - (a[1].pic || 0) || (b[1].photo || 0) - (a[1].photo || 0));
  const byHtml = byRows.length ? `<h2>Кто что сделал — по источникам</h2><p class="muted">Ролики рекламы — метки ad1…ad6. Расход — только на картинки; деньги за показы смотрите в Ads Manager.</p><div class="wrap"><table><thead><tr><th>Источник</th><th class="n">Зашли</th><th class="n">Фото</th><th class="n">Картинки</th><th class="n">Расход</th><th class="n">👍 / 👎</th><th class="n">Отзывы</th><th class="n">2-я картинка</th><th class="n">Хотели ещё</th><th class="n">«Хочу ещё»: 490 / 990</th></tr></thead><tbody>${byRows.map(([id, v]) => { const o = tot["src_" + id] || 0; return `<tr><td>${esc(SRCN[id] || (id.startsWith("t_ad") ? "Реклама, ролик " + id.slice(4) : id.startsWith("t_") ? "метка " + id.slice(2) : id))}</td><td class="n">${o || ""}</td><td class="n">${v.photo || ""}${o && v.photo ? ` <span class="muted">${Math.round((v.photo / o) * 100)}%</span>` : ""}</td><td class="n">${v.pic || ""}</td><td class="n">${v.pic ? "$" + (v.pic * oneAll).toFixed(2) : ""}</td><td class="n">${v.up || 0} / ${v.down || 0}</td><td class="n">${v.fb || ""}</td><td class="n">${v.second || ""}</td><td class="n">${v.more || ""}</td><td class="n">${v.want ? `<b>${v.want}</b>: ${v.wants || 0} / ${v.wantb || 0}` : ""}</td></tr>`; }).join("")}</tbody></table></div>` : "";
  const devHtml = Object.entries(d.devs || {}).filter(([, o]) => o && Object.keys(o).length).map(([day, o]) => { const a = Object.entries(o).sort((x, y) => y[1] - x[1]), n = a.reduce((q, x) => q + +x[1], 0), one = spent([days[day] || {}]).one; return `<h2>Кто рисовал бесплатно ${esc(day.slice(8) + "." + day.slice(5, 7))}</h2><p class="muted">Человек: <b>${a.length}</b>, картинок <b>${n}</b> ≈ $${(n * one).toFixed(2)}. Код устройства — без имени и телефона.</p><div class="wrap"><table><tbody>${a.slice(0, 50).map(([c, k]) => `<tr><td>${esc(c.slice(0, 5) + "-" + c.slice(5))}</td><td class="n">${esc(k)}</td><td class="n">$${(k * one).toFixed(3)}</td></tr>`).join("")}</tbody></table></div>`; }).join("");
  const todayKey = new Date().toISOString().slice(0, 10), td = days[todayKey] || {};
  const rendersToday = (td.render_free || 0) + (td.render_paid || 0);
  const moneyHtml = `<h2>Деньги</h2>
    <p class="muted">Бесплатных картинок в сутки на весь сайт: <b>${d.freeCap ?? "—"}</b></p>
    <p>Сегодня картинок: <b>${rendersToday}</b> (бесплатных ${td.render_free || 0}, платных ${td.render_paid || 0}) · расход на платном тарифе ≈ <b>$${spent([td]).cost.toFixed(2)}</b> · нажатий на пакеты: <b>${(td.pay_click_p3 || 0) + (td.pay_click_p10 || 0)}</b></p>
    <h2>Начислить вручную</h2>
    <p class="muted">Подарок или перенос купленных картинок на новый код устройства (оферта 4.2). Отрицательное число — снять.</p>
    <form id="grantForm" class="grant-form"><input name="device" placeholder="Код устройства ABCDE-FGHJK" required><input name="n" type="number" value="3" min="-100" max="100" required><input name="note" placeholder="Заметка (за что)"><button>Начислить вручную</button></form>
    <p class="muted">Начисления: ${(d.grants || []).slice(0, 10).map((g) => `${esc(new Date(g.at).toLocaleDateString("ru-RU"))} ${esc(g.device)} ${g.n > 0 ? "+" : ""}${esc(g.n)} (баланс ${esc(g.balance)})${g.note ? " — " + esc(g.note) : ""}`).join(" · ") || "пока нет"}</p>
    <h2>Оплаты картой (${(d.payments || []).length >= 100 ? "последние " : ""}${(d.payments || []).filter((p) => p.invoice).length})</h2>
    <div class="wrap"><table><thead><tr><th>Когда</th><th>Код устройства</th><th>Пакет</th><th class="n">Сумма</th><th>Статус</th><th></th></tr></thead><tbody>${(d.payments || []).filter((p) => p.invoice).map((p) => `<tr><td>${esc(new Date(p.at).toLocaleString("ru-RU"))}</td><td>${esc(String(p.device || "").slice(0, 5) + "-" + String(p.device || "").slice(5))}</td><td>${esc(p.pack)}</td><td class="n">${money(p.price)}</td><td>${p.test ? "тест · " : ""}${esc(p.status === "done" ? "начислено" : p.status === "test_skipped" ? "не начислено (тест)" : p.status === "pending" ? "начисляется" : p.status === "refunding" ? (Date.now() - (+p.refundAt || 0) > 10 * 60e3 ? `возврат ${money(p.amount)} прервался — проверь в кабинете Freedom Pay; картинки (${p.taken ?? 0}) могли быть сняты` : "возвращается…") : p.status === "refunded" ? `возвращено${+p.refunded > 0 ? (+p.refunded < +p.price ? ` ${money(p.refunded)} из ${money(p.price)} (частично)` : ` ${money(p.refunded)} (полностью)`) : ""}, снято ${p.taken ?? 0} карт.` : p.status === "refund_failed" ? "возврат не прошёл: " + (p.refundError || "") : p.status === "refund_unknown" ? "возврат: Freedom Pay не ответил — проверь в их кабинете" : p.status || "")}</td><td>${p.pid && (p.status === "done" || p.status === "refund_failed") ? `<button type="button" class="refund" data-mode="unused" data-pid="${esc(p.pid)}" data-price="${esc(p.price)}" data-n="${esc(p.n || "")}">Вернуть за неиспользованные</button> <button type="button" class="refund" data-mode="full" data-pid="${esc(p.pid)}" data-price="${esc(p.price)}" data-n="${esc(p.n || "")}">Вернуть всё</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="6" class="muted">Пока нет</td></tr>`}</tbody></table></div>`;
  $("#out").innerHTML = moneyHtml + byHtml + devHtml + `
    <h2>Воронка по дням</h2>
    <div class="wrap"><table><thead><tr><th>День (UTC)</th>${FUNNEL.map(([, n]) => `<th class="n">${n}</th>`).join("")}</tr></thead>
    <tbody>${totalRow}${dayRows || `<tr><td colspan="${FUNNEL.length + 1}" class="muted">Пока нет</td></tr>`}</tbody></table></div>${srcHtml}${badHtml}${errHtml}`;
  // начислить вручную по коду устройства
  const grant = async (device, n, note) => {
    const r = await fetch(API + "/api/admin/credits", { method: "POST", headers: { "content-type": "application/json", "x-admin-key": $("#key").value.trim() }, body: JSON.stringify({ device, n, note }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || r.status);
    if (j.warn) alert("Начислено, но: " + j.warn);
    return j.balance;
  };
  // возврат оплаты картой: деньги — через Freedom Pay, с баланса снимаем неизрасходованные картинки этой покупки
  $("#out").querySelectorAll("button.refund").forEach((b) => b.onclick = async () => {
    if (document.querySelector("button.refund[disabled]")) return;
    if (!confirm(b.dataset.mode === "full" ? `Вернуть ВСЮ сумму ${money(+b.dataset.price || 0)} (оферта 5.1: не начислилось или не рисует по нашей вине)? С баланса снимем оставшиеся картинки этой покупки. Отменить нельзя.` : `Вернуть деньги за неиспользованные картинки (оферта 5.2, пропорционально цене ${money(+b.dataset.price || 0)} за ${b.dataset.n || "?"} шт.)? Их снимем с баланса. Отменить нельзя.`)) return;
    $("#out").querySelectorAll(`button.refund[data-pid="${b.dataset.pid}"]`).forEach((x) => (x.disabled = true));
    try {
      const r = await fetch(API + "/api/admin/refund", { method: "POST", headers: { "content-type": "application/json", "x-admin-key": $("#key").value.trim() }, body: JSON.stringify({ pid: b.dataset.pid, mode: b.dataset.mode }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error === "nothing" ? "неиспользованных картинок нет — возвращать нечего" : j.text || j.status || j.error || r.status);
      alert(`Возврат ${money(j.refunded)} оформлен, снято картинок: ${j.taken}.\n\nЧек возврата Freedom Pay пока не пробивает — пробейте его вручную в кабинете re:Kassa (та же позиция, сумма ${money(j.refunded)}).`); load();
    } catch (e) { alert("Возврат не прошёл: " + why(e)); b.disabled = false; load(); }
  });
  $("#grantForm").onsubmit = async (e) => {
    e.preventDefault();
    const bt = e.target.querySelector("button"); if (bt.disabled) return; bt.disabled = true; // двойной клик начислял дважды (круг 54)
    const fd = new FormData(e.target);
    try { const bal = await grant(String(fd.get("device")), +fd.get("n"), String(fd.get("note") || "")); alert("Готово, баланс " + bal); load(); }
    catch (err) { alert("Не начислилось: " + why(err)); }
    finally { bt.disabled = false; }
  };
}
