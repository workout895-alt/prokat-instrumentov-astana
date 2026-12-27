/* Прокат / Ремонт инструментов — Астана
   Каталог, калькулятор аренды, заявка в WhatsApp */
(function () {
  'use strict';

  var WA_NUMBER = '77774060800';
  var MAX_QTY = 30;
  var RATE_LABEL = { hour: 'час', shift: 'смена (12 ч)', day: 'сутки' };
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function waUrl(text) {
    return 'https://wa.me/' + WA_NUMBER + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  function fmt(n) { return n.toLocaleString('ru-RU') + '\u00a0₸'; }
  function fmtPlain(n) { return n.toLocaleString('ru-RU').replace(/\u202f|\u00a0/g, ' '); }
  function plural(n, one, few, many) {
    var m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  /* ---------- Toast ---------- */
  var toastEl = $('#toast');
  var toastTimer = null;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-on'); }, 2800);
  }

  /* ---------- WhatsApp links ---------- */
  function initWaLinks() {
    $$('.js-wa').forEach(function (a) {
      var text = a.getAttribute('data-wa') || '';
      a.setAttribute('href', waUrl(text));
      if (!a.hasAttribute('target')) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); }
    });
  }

  /* ---------- Mobile menu ---------- */
  function initMenu() {
    var burger = $('#burger');
    var mnav = $('#mnav');
    if (!burger || !mnav) return;
    if ('inert' in HTMLElement.prototype) mnav.inert = true;

    function setOpen(open) {
      document.body.classList.toggle('menu-open', open);
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
      burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
      mnav.setAttribute('aria-hidden', open ? 'false' : 'true');
      if ('inert' in HTMLElement.prototype) mnav.inert = !open;
      if (open) {
        var first = $('a', mnav);
        window.requestAnimationFrame(function () { if (first) first.focus({ preventScroll: true }); });
      }
    }
    burger.addEventListener('click', function () {
      setOpen(!document.body.classList.contains('menu-open'));
    });
    $$('a', mnav).forEach(function (a) {
      a.addEventListener('click', function () { setOpen(false); });
    });
    document.addEventListener('keydown', function (e) {
      if (!document.body.classList.contains('menu-open')) return;
      if (e.key === 'Escape') { setOpen(false); burger.focus(); return; }
      if (e.key !== 'Tab') return;
      var focusables = [burger].concat($$('a, button', mnav));
      var first = focusables[0], last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 960 && document.body.classList.contains('menu-open')) setOpen(false);
    });
  }

  /* ---------- Catalog + calculator ---------- */
  var ITEMS = {};
  var cart = new Map(); // id -> { rate, qty }
  var order = [];       // ids in cart order
  var calcInView = false;

  function initCatalog() {
    $$('#catalog-grid .item').forEach(function (card) {
      var id = card.getAttribute('data-id');
      ITEMS[id] = {
        id: id,
        cat: card.getAttribute('data-cat'),
        code: $('.item-code', card).textContent.trim(),
        name: card.getAttribute('data-name'),
        h: Number(card.getAttribute('data-h')),
        s: Number(card.getAttribute('data-s')),
        d: Number(card.getAttribute('data-d'))
      };
    });

    // Цены на кнопках быстрого выбора берём из тех же data-атрибутов, что и калькулятор
    $$('.quick-btn').forEach(function (btn) {
      var it = ITEMS[btn.getAttribute('data-quick')];
      var span = $('span', btn);
      if (it && span) span.textContent = fmt(it.d) + '/сутки';
    });

    var filters = $('#filters');
    var countEl = $('#cat-count');
    var emptyEl = $('#cat-empty');
    var cards = $$('#catalog-grid .item');
    var total = cards.length;

    function applyFilter(cat) {
      var shown = 0;
      cards.forEach(function (card) {
        var match = cat === 'all' || card.getAttribute('data-cat') === cat;
        card.classList.toggle('is-hidden', !match);
        if (match) shown++;
      });
      if (countEl) countEl.textContent = 'Показано ' + shown + ' из ' + total;
      if (emptyEl) emptyEl.hidden = shown !== 0;
    }

    if (filters) {
      filters.addEventListener('click', function (e) {
        var btn = e.target.closest('.fchip');
        if (!btn) return;
        $$('.fchip', filters).forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        applyFilter(btn.getAttribute('data-filter'));
      });
    }

    // Делегирование: кнопки «В расчёт» и быстрые позиции
    document.addEventListener('click', function (e) {
      var addBtn = e.target.closest('[data-add]');
      if (addBtn) { addItem(addBtn.getAttribute('data-add')); return; }
      var quickBtn = e.target.closest('[data-quick]');
      if (quickBtn) { addItem(quickBtn.getAttribute('data-quick')); }
    });
  }

  function cartRow(id) { return $('#calc-list .crow[data-id="' + id + '"]'); }

  function addItem(id) {
    var item = ITEMS[id];
    if (!item) return;
    var entry = cart.get(id);
    if (entry) {
      if (entry.qty >= MAX_QTY) { toast('Максимум ' + MAX_QTY + ' единиц одной позиции — остальное уточните в WhatsApp'); return; }
      entry.qty += 1;
      var row = cartRow(id);
      if (row) updateRow(row, entry);
      toast(item.name + ' — количество увеличено');
    } else {
      cart.set(id, { rate: 'day', qty: 1 });
      order.push(id);
      renderRow(item, cart.get(id));
      toast(item.name + ' — добавлено в расчёт');
    }
    syncUI();
  }

  function removeItem(id) {
    if (!cart.has(id)) return;
    var idx = order.indexOf(id);
    order.splice(idx, 1);
    cart.delete(id);
    var row = cartRow(id);
    if (row) row.remove();
    syncUI();
    // Возврат фокуса в список или на быстрый выбор
    var dels = $$('#calc-list .crow-del');
    if (dels.length) {
      (dels[Math.min(idx, dels.length - 1)]).focus({ preventScroll: false });
    } else {
      var quick = $('#quick-add .quick-btn');
      if (quick) quick.focus({ preventScroll: false });
    }
  }

  function renderRow(item, entry) {
    var list = $('#calc-list');
    var el = document.createElement('div');
    el.className = 'crow';
    el.setAttribute('data-id', item.id);
    el.innerHTML =
      '<div class="crow-main">' +
        '<span class="crow-code">' + item.code + '</span>' +
        '<h3 class="crow-name">' + item.name + '</h3>' +
        '<button class="crow-del" type="button" data-del="' + item.id + '" aria-label="Убрать «' + item.name + '» из расчёта">×</button>' +
      '</div>' +
      '<div class="crow-controls">' +
        '<div class="seg" role="group" aria-label="Тариф: ' + item.name + '">' +
          '<button class="seg-btn" type="button" data-rate="hour" aria-pressed="false">Час <span>' + fmt(item.h) + '</span></button>' +
          '<button class="seg-btn" type="button" data-rate="shift" aria-pressed="false">Смена <span>' + fmt(item.s) + '</span></button>' +
          '<button class="seg-btn" type="button" data-rate="day" aria-pressed="false">Сутки <span>' + fmt(item.d) + '</span></button>' +
        '</div>' +
        '<div class="qty" role="group" aria-label="Количество: ' + item.name + '">' +
          '<button class="qty-btn" type="button" data-delta="-1" aria-label="Уменьшить количество">−</button>' +
          '<output class="qty-val" aria-live="polite">1</output>' +
          '<button class="qty-btn" type="button" data-delta="1" aria-label="Увеличить количество">+</button>' +
        '</div>' +
        '<p class="crow-sum"><b></b>\u00a0₸</p>' +
      '</div>';
    list.appendChild(el);
    updateRow(el, entry);
  }

  function updateRow(row, entry) {
    var id = row.getAttribute('data-id');
    var item = ITEMS[id];
    $$('.seg-btn', row).forEach(function (b) {
      var on = b.getAttribute('data-rate') === entry.rate;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var qtyEl = $('.qty-val', row);
    if (qtyEl) qtyEl.textContent = String(entry.qty);
    var minus = $('.qty-btn[data-delta="-1"]', row);
    var plus = $('.qty-btn[data-delta="1"]', row);
    if (minus) minus.disabled = entry.qty <= 1;
    if (plus) plus.disabled = entry.qty >= MAX_QTY;
    var sumEl = $('.crow-sum b', row);
    if (sumEl) sumEl.textContent = fmtPlain(entry.qty * item[entry.rate === 'hour' ? 'h' : entry.rate === 'shift' ? 's' : 'd']);
  }

  function initCalc() {
    var list = $('#calc-list');
    if (!list) return;

    list.addEventListener('click', function (e) {
      var row = e.target.closest('.crow');
      if (!row) return;
      var id = row.getAttribute('data-id');
      var entry = cart.get(id);
      if (!entry) return;

      var del = e.target.closest('.crow-del');
      if (del) { removeItem(id); return; }

      var rateBtn = e.target.closest('.seg-btn');
      if (rateBtn) {
        var rate = rateBtn.getAttribute('data-rate');
        if (rate !== entry.rate) { entry.rate = rate; updateRow(row, entry); syncUI(); }
        return;
      }
      var qtyBtn = e.target.closest('.qty-btn');
      if (qtyBtn) {
        var delta = Number(qtyBtn.getAttribute('data-delta'));
        var next = Math.min(MAX_QTY, Math.max(1, entry.qty + delta));
        if (next !== entry.qty) {
          entry.qty = next;
          updateRow(row, entry);
          syncUI();
          // Фокус остаётся на кнопке; если она задизейблилась — переводим на соседнюю
          if (qtyBtn.disabled) {
            var other = $('.qty-btn[data-delta="' + (delta > 0 ? '-1' : '1') + '"]', row);
            if (other) other.focus();
          }
        }
      }
    });

    // Прячем плавающую панель, пока калькулятор и так на экране
    var calcSection = $('#calc');
    if (calcSection && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        var next = entries[0].isIntersecting;
        if (next !== calcInView) { calcInView = next; syncUI(); }
      }, { rootMargin: '-12% 0px -12% 0px', threshold: 0 }).observe(calcSection);
    }

    syncUI();
  }

  function totals() {
    var total = 0, units = 0;
    cart.forEach(function (entry, id) {
      var item = ITEMS[id];
      var price = item[entry.rate === 'hour' ? 'h' : entry.rate === 'shift' ? 's' : 'd'];
      total += entry.qty * price;
      units += entry.qty;
    });
    return { total: total, units: units, count: cart.size };
  }

  function syncUI() {
    var t = totals();

    var emptyEl = $('#calc-empty');
    if (emptyEl) emptyEl.hidden = t.count > 0;

    var sumCount = $('#sum-count');
    var sumUnits = $('#sum-units');
    var sumTotal = $('#sum-total');
    if (sumCount) sumCount.textContent = String(t.count);
    if (sumUnits) sumUnits.textContent = String(t.units);
    if (sumTotal) sumTotal.textContent = fmt(t.total);

    // Кнопки в каталоге
    $$('#catalog-grid .item-add').forEach(function (btn) {
      var id = btn.getAttribute('data-add');
      var entry = cart.get(id);
      var item = ITEMS[id];
      btn.classList.toggle('is-added', !!entry);
      $('.item-add-sign', btn).textContent = entry ? '✓' : '+';
      $('.item-add-txt', btn).textContent = entry ? 'В расчёте · ' + entry.qty : 'В расчёт';
      btn.setAttribute('aria-label', entry
        ? item.name + ' уже в расчёте (' + entry.qty + '). Нажмите, чтобы увеличить количество'
        : 'Добавить «' + item.name + '» в расчёт');
    });

    // Мобильная панель
    var bar = $('#calc-bar');
    var barText = $('#bar-text');
    var on = t.count > 0 && !calcInView;
    if (bar) {
      bar.classList.toggle('is-on', on);
      bar.setAttribute('aria-hidden', on ? 'false' : 'true');
      if (barText) barText.textContent = t.count + ' ' + plural(t.count, 'позиция', 'позиции', 'позиций') + ' · ' + fmt(t.total);
    }
    document.body.classList.toggle('bar-on', on);
  }

  /* ---------- Сообщение для WhatsApp ---------- */
  function buildMessage(includeContact) {
    var lines = ['Здравствуйте! Хочу арендовать инструмент:'];
    order.forEach(function (id) {
      var item = ITEMS[id];
      var entry = cart.get(id);
      var price = item[entry.rate === 'hour' ? 'h' : entry.rate === 'shift' ? 's' : 'd'];
      lines.push('• ' + item.name + ' — ' + RATE_LABEL[entry.rate] + ': ' + entry.qty + ' × ' + fmtPlain(price) + ' ₸ = ' + fmtPlain(entry.qty * price) + ' ₸');
    });
    var t = totals();
    lines.push('Итого: ' + fmtPlain(t.total) + ' ₸');
    if (includeContact) {
      var name = ($('#f-name') && $('#f-name').value || '').trim();
      var phone = ($('#f-phone') && $('#f-phone').value || '').trim();
      var note = ($('#f-note') && $('#f-note').value || '').trim();
      var extra = [];
      if (name) extra.push('Имя: ' + name);
      if (phone) extra.push('Телефон: ' + phone);
      if (note) extra.push('Комментарий: ' + note);
      if (extra.length) { lines.push(''); lines = lines.concat(extra); }
    }
    lines.push('');
    lines.push('Подскажите, пожалуйста, есть ли в наличии и на какой срок можно оформить.');
    return lines.join('\n');
  }

  function initForm() {
    var form = $('#lead-form');
    if (!form) return;
    var phone = $('#f-phone');
    var phoneErr = $('#f-phone-err');
    var submit = $('#wa-submit');
    var submitTxt = $('#wa-submit-t');
    var copyBtn = $('#copy-calc');

    function phoneValid(value) {
      var digits = value.replace(/\D/g, '');
      return digits.length >= 10 && digits.length <= 11;
    }
    function setPhoneError(show) {
      if (!phone || !phoneErr) return;
      phoneErr.hidden = !show;
      phone.classList.toggle('is-invalid', show);
      phone.setAttribute('aria-invalid', show ? 'true' : 'false');
    }
    if (phone) {
      phone.addEventListener('input', function () {
        if (!phoneErr.hidden && phoneValid(phone.value)) setPhoneError(false);
      });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (cart.size === 0) {
        toast('Сначала добавьте инструмент в расчёт');
        var first = $('#quick-add .quick-btn');
        if (first) first.focus();
        return;
      }
      if (phone && phone.value.trim() !== '' && !phoneValid(phone.value)) {
        setPhoneError(true);
        phone.focus();
        return;
      }
      setPhoneError(false);
      var url = waUrl(buildMessage(true));
      if (submit) submit.disabled = true;
      if (submitTxt) submitTxt.textContent = 'Открываем WhatsApp…';
      var win = window.open(url, '_blank', 'noopener');
      setTimeout(function () {
        if (submit) submit.disabled = false;
        if (submitTxt) submitTxt.textContent = 'Отправить заявку в WhatsApp';
        if (!win) { window.location.href = url; return; }
        toast('WhatsApp открыт — нажмите «Отправить» в чате');
      }, 600);
    });

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        if (cart.size === 0) {
          toast('Сначала добавьте инструмент в расчёт');
          var first = $('#quick-add .quick-btn');
          if (first) first.focus();
          return;
        }
        var text = buildMessage(true);
        function done() { toast('Расчёт скопирован — вставьте его в WhatsApp или заметки'); }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
        } else {
          fallbackCopy(text, done);
        }
      });
    }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    ta.remove();
    if (ok) done(); else toast('Не удалось скопировать — выделите текст вручную');
  }

  /* ---------- Отзывы: стрелки ---------- */
  function initReviews() {
    var track = $('#rev-track');
    var prev = $('#rev-prev');
    var next = $('#rev-next');
    if (!track || !prev || !next) return;

    function step() {
      var card = $('.rev', track);
      return card ? card.getBoundingClientRect().width + 16 : 360;
    }
    function update() {
      var max = track.scrollWidth - track.clientWidth;
      prev.disabled = track.scrollLeft <= 2;
      next.disabled = track.scrollLeft >= max - 2;
    }
    prev.addEventListener('click', function () { track.scrollBy({ left: -step(), behavior: reduceMotion ? 'auto' : 'smooth' }); });
    next.addEventListener('click', function () { track.scrollBy({ left: step(), behavior: reduceMotion ? 'auto' : 'smooth' }); });
    track.addEventListener('scroll', function () { window.requestAnimationFrame(update); }, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  /* ---------- Start ---------- */
  function init() {
    initWaLinks();
    initMenu();
    initCatalog();
    initCalc();
    initForm();
    initReviews();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
