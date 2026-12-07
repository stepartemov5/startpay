const STORE = 'pay_vault';
const ITER = 600000;
const IDLE = 5 * 60 * 1000;
const COLORS = [
    'linear-gradient(135deg,#4facfe,#00f2fe)',
    'linear-gradient(135deg,#667eea,#764ba2)',
    'linear-gradient(135deg,#f093fb,#f5576c)',
    'linear-gradient(135deg,#43e97b,#38f9d7)',
    'linear-gradient(135deg,#fa709a,#fee140)',
    'linear-gradient(135deg,#ff6a00,#ee0979)',
    'linear-gradient(135deg,#11998e,#38ef7d)',
    'linear-gradient(135deg,#8e2de2,#4a00e0)',
    'linear-gradient(135deg,#2193b0,#6dd5ed)',
    'linear-gradient(135deg,#232526,#414345)',
    'linear-gradient(135deg,#0f2027,#2c5364)',
    'linear-gradient(135deg,#c33764,#1d2671)',
    'linear-gradient(135deg,#ff9966,#ff5e62)',
    'linear-gradient(135deg,#8360c3,#2ebf91)',
    'linear-gradient(135deg,#ee9ca7,#ffdde1)',
    'linear-gradient(135deg,#654ea3,#eaafc8)',
    'linear-gradient(135deg,#56ab2f,#a8e063)',
    'linear-gradient(135deg,#614385,#516395)',
    'linear-gradient(135deg,#fc4a1a,#f7b733)',
    'linear-gradient(135deg,#355c7d,#6c5b7b,#c06c84)',
    'linear-gradient(135deg,#74ebd5,#acb6e5)'
];

const PALETTE = [0, 1, 2, 3, 5, 6, 8, 11, 14, 15, 18, 20];

const enc = new TextEncoder();
const dec = new TextDecoder();
const $ = id => document.getElementById(id);
const st = { key: null, salt: null, it: ITER, cards: [], color: 0, idle: null, busy: false, credential: 'pin', favoritesOnly: false, editingCardId: null };

const toB64 = buf => {
    let s = '';
    new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); });
    return btoa(s);
};
const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
}

const NOTE_ICONS = { success: 'bx-check-circle', error: 'bx-error-circle', info: 'bx-info-circle' };

function notify(text, type = 'info') {
    const n = el('div', 'notification ' + type);
    n.append(el('i', 'bx ' + NOTE_ICONS[type]), el('span', '', text), el('div', 'notification-bar'));
    $('notifications').appendChild(n);
    setTimeout(() => {
        n.classList.add('out');
        setTimeout(() => n.remove(), 400);
    }, 3000);
}

function notifyUndo(card, previousCards) {
    const n = el('div', 'notification success undo-notification');
    const message = el('span', '', 'карта удалена');
    const undo = el('button', 'undo-button', 'вернуть · 5');
    const bar = el('div', 'notification-bar');
    bar.style.animationDuration = '5s';
    n.append(el('i', 'bx bx-check-circle'), message, undo, bar);
    $('notifications').appendChild(n);

    let remaining = 5;
    const countdown = setInterval(() => {
        remaining -= 1;
        undo.textContent = 'вернуть · ' + remaining;
        if (remaining <= 0) {
            clearInterval(countdown);
            n.classList.add('out');
            setTimeout(() => n.remove(), 400);
        }
    }, 1000);

    undo.addEventListener('click', async () => {
        clearInterval(countdown);
        n.remove();
        const deletedCards = st.cards;
        st.cards = previousCards;
        if (await safeSave('не удалось вернуть карту')) {
            render();
        } else {
            st.cards = deletedCards;
            render();
        }
    });
}

function fail(id, msg) {
    const f = $(id).closest('.field');
    f.querySelector('.field-error').textContent = msg;
    f.classList.remove('invalid');
    void f.offsetWidth;
    f.classList.add('invalid');
    $(id).focus();
}

function setBusy(on, creating = false) {
    $('lock-submit').disabled = on;
    $('lock-label').textContent = on
        ? (creating ? 'секунду...' : 'секунду...')
        : (readVault() === null ? 'создать хранилище' : 'открыть хранилище');
}

function mini(icon, label) {
    const b = el('button', 'mini');
    b.type = 'button';
    b.append(el('i', 'bx ' + icon), el('span', '', label));
    return b;
}

document.addEventListener('input', e => {
    const f = e.target.closest('.field');
    if (f) f.classList.remove('invalid');
});

function revealPage(element) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.classList.remove('page-reveal');
    void element.offsetWidth;
    element.classList.add('page-reveal');
    element.addEventListener('animationend', () => element.classList.remove('page-reveal'), { once: true });
}

document.querySelectorAll('[data-password-toggle]').forEach(button => {
    const input = $(button.dataset.passwordToggle);
    button.addEventListener('click', () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        button.querySelector('i').className = 'bx ' + (show ? 'bx-eye-slash' : 'bx-eye');
    });
});

function resetPasswordToggles() {
    document.querySelectorAll('[data-password-toggle]').forEach(button => {
        const input = $(button.dataset.passwordToggle);
        if (input) input.type = 'password';
        const icon = button.querySelector('i');
        if (icon) icon.className = 'bx bx-eye';
    });
}

function sanitizePin(input) {
    if (input.dataset.credentialMode === 'legacy') return;
    const start = input.selectionStart ?? input.value.length;
    const digitsBefore = input.value.slice(0, start).replace(/\D/g, '').length;
    input.value = input.value.replace(/\D/g, '').slice(0, 12);
    input.setSelectionRange(Math.min(digitsBefore, input.value.length), Math.min(digitsBefore, input.value.length));
}

['pw', 'pw2', 'pin-new', 'pin-confirm'].forEach(id => {
    $(id).addEventListener('input', event => sanitizePin(event.currentTarget));
});

const PIN_HINTS = [
    'чем длиннее PIN-код, тем он надёжнее: лучше от 8 цифр.',
    'слишком короткий PIN-код: нужно минимум 6 цифр.',
    'базовая защита: лучше 8 цифр и больше.',
    'хорошая защита.',
    'надёжная защита.'
];

function pinLevel(length) {
    if (length >= 10) return 3;
    if (length >= 8) return 2;
    if (length >= 6) return 1;
    return 0;
}

function isWeakPin(pin) {
    if (pin.length < 6) return false;
    if (/^(\d)\1+$/.test(pin)) return true;

    const digits = [...pin].map(Number);
    let run = 1;
    let longestRun = 1;
    let direction = 0;

    for (let i = 1; i < digits.length; i++) {
        const step = (digits[i] - digits[i - 1] + 10) % 10;

        if (step === 1 || step === 9) {
            run = step === direction ? run + 1 : 2;
            direction = step;
            longestRun = Math.max(longestRun, run);
        } else {
            run = 1;
            direction = 0;
        }
    }

    if (longestRun >= 7 || longestRun === digits.length) return true;

    for (let size = 1; size <= Math.floor(pin.length / 2); size++) {
        if (pin.length % size === 0 && pin === pin.slice(0, size).repeat(pin.length / size)) return true;
    }

    return false;
}

function updatePinHint(inputId, hintId) {
    const pin = $(inputId).value;
    const length = pin.length;
    const level = pinLevel(length);
    const weak = isWeakPin(pin);
    const hint = $(hintId);

    hint.dataset.level = weak ? 'weak' : String(level);
    hint.querySelector('p').textContent = length === 0
        ? PIN_HINTS[0]
        : length < 6
            ? PIN_HINTS[1]
            : weak
                ? 'слабый PIN-код: такую комбинацию легче угадать.'
                : PIN_HINTS[level + 1];
}

[['pw', 'pin-hint'], ['pin-new', 'pin-new-hint']].forEach(([inputId, hintId]) => {
    $(inputId).addEventListener('input', () => updatePinHint(inputId, hintId));
});

async function deriveKey(pw, salt, it) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations: it, hash: 'SHA-256' },
        base,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
}

async function persist() {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const buf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, st.key, enc.encode(JSON.stringify(st.cards)));
    localStorage.setItem(STORE, JSON.stringify({ v: 1, credential: st.credential || 'legacy', it: st.it, salt: toB64(st.salt), iv: toB64(iv), data: toB64(buf) }));
}

async function safeSave(errorText = 'не удалось сохранить изменения') {
    try {
        await persist();
        return true;
    } catch {
        notify(errorText, 'error');
        return false;
    }
}

function readVault() {
    const raw = localStorage.getItem(STORE);
    if (raw === null) return null;
    try {
        return JSON.parse(raw);
    } catch {
        return {};
    }
}

function configureCredentialFields(legacy = false, exists = false) {
    const pw = $('pw');
    const pw2 = $('pw2');
    $('pw-label').textContent = legacy
        ? 'введите пароль'
        : exists
            ? 'введите PIN-код'
            : 'создайте PIN-код';
    $('pw2-field').querySelector('label').textContent = 'повторите PIN-код';
    if (legacy) pw.removeAttribute('maxlength');
    else pw.maxLength = 12;
    pw.inputMode = legacy ? 'text' : 'numeric';
    pw.removeAttribute('pattern');
    if (!legacy) pw.setAttribute('pattern', '[0-9]*');
    pw2.maxLength = 12;
    pw2.inputMode = 'numeric';
    pw2.setAttribute('pattern', '[0-9]*');
    pw.dataset.credentialMode = legacy ? 'legacy' : 'pin';
}

function showLock() {
    const stored = readVault();
    const exists = stored !== null;
    const legacy = exists && stored.credential !== 'pin';
    $('vault').classList.add('hidden');
    $('lock-btn').classList.add('hidden');
    $('lock').classList.remove('hidden');
    revealPage($('lock'));
    $('lock-title').textContent = exists ? 'вход в хранилище' : 'создание хранилища';
    $('lock-sub').textContent = legacy
        ? 'введите пароль, чтобы открыть хранилище.'
        : exists
            ? 'введите PIN-код, чтобы открыть хранилище.'
            : 'создайте PIN-код из 6–12 цифр. он будет использоваться для шифрования данных карт.';
    configureCredentialFields(legacy, exists);
    $('lock-label').textContent = exists ? 'открыть хранилище' : 'создать хранилище';
    $('lock-submit').querySelector('i').className = 'bx ' + (exists ? 'bx-lock-open' : 'bx-lock');
    $('pw2-field').classList.toggle('hidden', exists);
    $('pin-hint').classList.toggle('hidden', exists);
    $('wipe').classList.toggle('hidden', !exists);
    wipeLabel = legacy ? 'забыли пароль?' : 'забыли PIN-код?';
    $('wipe').textContent = wipeLabel;
    $('pw').value = '';
    $('pw2').value = '';
    updatePinHint('pw', 'pin-hint');
    resetPasswordToggles();
    $('pw').focus();
}

function showVault() {
    $('lock').classList.add('hidden');
    $('vault').classList.remove('hidden');
    revealPage($('vault'));
    $('lock-btn').classList.remove('hidden');
    $('change-pin-btn').classList.remove('hidden');
    render();
    bump();
}

function lockNow() {
    st.key = null;
    st.salt = null;
    st.cards = [];
    st.credential = 'pin';
    $('change-pin-btn').classList.add('hidden');
    clearTimeout(st.idle);
    closePanel();
    $('cards').replaceChildren();
    showLock();
}

function bump() {
    clearTimeout(st.idle);
    if (st.key) st.idle = setTimeout(lockNow, IDLE);
}

async function submit() {
    if (st.busy) return;
    const pw = $('pw').value;
    const stored = readVault();
    const creating = stored === null;
    const pinCredential = creating || stored.credential === 'pin';

    if (!pw) return fail('pw', pinCredential ? 'введите PIN-код' : 'введите пароль');
    if (pinCredential && !/^\d{4,12}$/.test(pw)) {
        return fail('pw', creating ? 'PIN-код должен содержать от 6 до 12 цифр' : 'PIN-код состоит из 4–12 цифр');
    }
    if (creating && pw.length < 6) {
        return fail('pw', 'PIN-код должен содержать от 6 до 12 цифр');
    }
    if (creating && pw !== $('pw2').value) {
        return fail('pw2', $('pw2').value ? 'PIN-коды не совпадают' : 'повторите PIN-код');
    }

    st.busy = true;
    setBusy(true, creating);
    try {
        if (creating) {
            st.salt = crypto.getRandomValues(new Uint8Array(16));
            st.it = ITER;
            st.credential = 'pin';
            st.key = await deriveKey(pw, st.salt, st.it);
            st.cards = [];
            await persist();
        } else {
            const salt = fromB64(stored.salt);
            const it = stored.it || ITER;
            const key = await deriveKey(pw, salt, it);
            const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(stored.iv) }, key, fromB64(stored.data));
            st.cards = JSON.parse(dec.decode(plain));
            st.key = key;
            st.salt = salt;
            st.it = it;
            st.credential = stored.credential || 'legacy';
        }
        $('pw').value = '';
        $('pw2').value = '';
        resetPasswordToggles();
        showVault();
        if (st.credential === 'legacy') {
            notify('пароль можно заменить на PIN-код через кнопку «изменить PIN»', 'info');
        }
    } catch {
        st.key = null;
        if (creating) notify('не удалось создать хранилище', 'error');
        else fail('pw', pinCredential ? 'неверный PIN-код' : 'неверный пароль');
    } finally {
        st.busy = false;
        setBusy(false);
    }
}

const mask = n => '•••• •••• •••• ' + n.slice(-4);
const fmt = n => n.replace(/\D/g, '').slice(0, 19).replace(/(.{4})(?=.)/g, '$1 ');

function render() {
    const list = $('cards');
    list.replaceChildren();
    const visibleCards = st.favoritesOnly ? st.cards.filter(c => c.favorite) : st.cards;
    const filter = $('favorites-filter');
    filter.classList.toggle('active', st.favoritesOnly);
    filter.setAttribute('aria-pressed', String(st.favoritesOnly));
    filter.querySelector('span').textContent = st.favoritesOnly ? 'все карты' : 'избранное';
    if (!visibleCards.length) {
        const box = el('div', 'empty');
        box.append(
            el('i', 'bx ' + (st.favoritesOnly ? 'bx-star' : 'bx-credit-card')),
            el('p', '', st.favoritesOnly ? 'в избранном пока нет карт' : 'пока нет сохранённых карт')
        );
        list.appendChild(box);
        return;
    }
    visibleCards.forEach(c => list.appendChild(cardEl(c)));
}

function bindCardTilt(card) {
    if (!window.matchMedia('(pointer: fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    card.addEventListener('pointermove', event => {
        if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
        const rect = card.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - .5;
        const y = (event.clientY - rect.top) / rect.height - .5;
        card.style.setProperty('--tilt-x', `${(-y * 7).toFixed(2)}deg`);
        card.style.setProperty('--tilt-y', `${(x * 9).toFixed(2)}deg`);
        card.style.setProperty('--lift', '-2px');
    });
    card.addEventListener('pointerleave', () => {
        card.style.setProperty('--tilt-x', '0deg');
        card.style.setProperty('--tilt-y', '0deg');
        card.style.setProperty('--lift', '0px');
    });
}

function cardEl(c) {
    const card = el('div', 'card');
    card.style.background = COLORS[c.color] || COLORS[0];
    bindCardTilt(card);

    const alias = el('input', 'alias');
    alias.value = c.alias;
    alias.maxLength = 20;
    alias.addEventListener('change', () => {
        c.alias = alias.value.trim() || 'карта';
        alias.value = c.alias;
        safeSave();
    });

    const favorite = mini(c.favorite ? 'bx-star' : 'bx-star', c.favorite ? 'в избранном' : 'в избранное');
    favorite.classList.toggle('favorite-active', Boolean(c.favorite));
    favorite.querySelector('i').className = c.favorite ? 'bxf bx-star' : 'bx bx-star';
    favorite.addEventListener('click', async () => {
        const previous = Boolean(c.favorite);
        c.favorite = !previous;
        if (await safeSave('не удалось изменить избранное')) {
            render();
        } else {
            c.favorite = previous;
        }
    });

    const edit = mini('bx-edit-alt', 'изменить');
    edit.addEventListener('click', () => openPanel(c));

    const del = mini('bx-trash', 'удалить');
    const top = el('div', 'card-top');
    const topActions = el('div', 'card-top-actions');
    topActions.append(favorite, edit, del);
    top.append(alias, topActions);

    const num = el('div', 'num', mask(c.number));

    const eye = mini('bx-eye', 'показать');
    const copy = mini('bx-copy', 'копировать');
    const acts = el('div', 'acts');
    acts.append(eye, copy);
    const meta = el('div', 'meta');
    meta.append(el('span', '', c.cur), el('span', '', c.exp));
    const foot = el('div', 'foot');
    foot.append(meta, acts);

    let shown = false;
    eye.addEventListener('click', () => {
        shown = !shown;
        num.textContent = shown ? fmt(c.number) : mask(c.number);
        eye.querySelector('span').textContent = shown ? 'скрыть' : 'показать';
        eye.querySelector('i').className = 'bx ' + (shown ? 'bx-eye-slash' : 'bx-eye');
    });

    copy.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(c.number);
            notify('номер скопирован', 'success');
        } catch {
            notify('не удалось скопировать', 'error');
        }
    });

    del.addEventListener('click', () => {
        document.querySelector('.confirm-delete-notification')?.remove();

        const confirmation = el('div', 'notification confirm-delete-notification');
        const message = el('span', '', 'удалить карту?');
        const actions = el('div', 'notification-actions');
        const cancel = el('button', 'notification-action', 'отмена');
        const confirm = el('button', 'notification-action delete-confirm-action', 'удалить');
        actions.append(cancel, confirm);
        confirmation.append(el('i', 'bx bx-error-circle'), message, actions);
        $('notifications').appendChild(confirmation);

        cancel.addEventListener('click', () => confirmation.remove());
        confirm.addEventListener('click', async () => {
            confirmation.remove();
            const previousCards = st.cards;
            st.cards = st.cards.filter(x => x.id !== c.id);
            if (await safeSave('не удалось удалить карту')) {
                render();
                notifyUndo(c, previousCards);
            } else {
                st.cards = previousCards;
                render();
            }
        });
    });

    card.append(top, num, foot);
    return card;
}

function luhn(n) {
    let sum = 0;
    let dbl = false;
    for (let i = n.length - 1; i >= 0; i--) {
        let d = Number(n[i]);
        if (dbl) {
            d *= 2;
            if (d > 9) d -= 9;
        }
        sum += d;
        dbl = !dbl;
    }
    return sum % 10 === 0;
}

function validExp(s) {
    if (!/^\d\d\/\d\d$/.test(s)) return false;
    const m = Number(s.slice(0, 2));
    const y = 2000 + Number(s.slice(3));
    return m >= 1 && m <= 12 && new Date(y, m, 1) > new Date();
}

function pick(i) {
    st.color = i;
    document.querySelectorAll('.dot').forEach(d => {
        const active = Number(d.dataset.color) === i;
        d.classList.toggle('active', active);
        d.setAttribute('aria-pressed', String(active));
    });
}

function buildDots() {
    PALETTE.forEach(colorIndex => {
        const d = el('button', 'dot');
        d.type = 'button';
        d.dataset.color = String(colorIndex);
        d.style.background = COLORS[colorIndex];
        d.setAttribute('aria-pressed', 'false');
        d.append(el('i', 'bx bx-check'));
        d.addEventListener('click', () => pick(colorIndex));
        $('dots').appendChild(d);
    });
    pick(PALETTE[0]);
}

let currencyCloseTimer = 0;

function openCurrencyMenu() {
    clearTimeout(currencyCloseTimer);
    const menu = $('f-cur-menu');
    menu.hidden = false;
    void menu.offsetWidth;
    $('currency-select').classList.add('open');
    $('f-cur-trigger').setAttribute('aria-expanded', 'true');
}

function closeCurrencyMenu() {
    clearTimeout(currencyCloseTimer);
    const select = $('currency-select');
    const menu = $('f-cur-menu');
    select.classList.remove('open');
    $('f-cur-trigger').setAttribute('aria-expanded', 'false');
    currencyCloseTimer = setTimeout(() => {
        if (!select.classList.contains('open')) menu.hidden = true;
    }, 250);
}

$('f-cur-trigger').addEventListener('click', () => {
    if ($('f-cur-menu').hidden) openCurrencyMenu();
    else closeCurrencyMenu();
});

document.querySelectorAll('.select-option').forEach(option => {
    option.addEventListener('click', () => {
        const value = option.dataset.value;
        $('f-cur').value = value;
        $('f-cur-label').textContent = value;
        document.querySelectorAll('.select-option').forEach(item => {
            item.setAttribute('aria-selected', String(item === option));
        });
        closeCurrencyMenu();
    });
});

document.addEventListener('pointerdown', event => {
    if (!$('currency-select').contains(event.target)) closeCurrencyMenu();
});

function openPanel(card = null) {
    closePanel();
    st.editingCardId = card ? card.id : null;
    $('panel').querySelector('h2').textContent = card ? 'изменить карту' : 'новая карта';
    $('save').querySelector('span').textContent = 'сохранить';
    if (card) {
        $('f-alias').value = card.alias || '';
        $('f-number').value = fmt(card.number);
        $('f-exp').value = card.exp;
        $('f-cur').value = card.cur;
        $('f-cur-label').textContent = card.cur;
        document.querySelectorAll('.select-option').forEach(option => option.setAttribute('aria-selected', String(option.dataset.value === card.cur)));
        pick(Number.isInteger(card.color) ? card.color : 0);
    }
    $('overlay').classList.add('open');
    $('panel').classList.add('open');
    $('f-alias').focus();
}

function openPinPanel() {
    closePanel();
    const legacy = st.credential !== 'pin';
    $('pin-current-label').textContent = legacy ? 'введите текущий пароль' : 'введите текущий PIN-код';
    if (legacy) $('pin-current').removeAttribute('maxlength');
    else $('pin-current').maxLength = 12;
    $('pin-current').inputMode = legacy ? 'text' : 'numeric';
    $('pin-current').dataset.credentialMode = legacy ? 'legacy' : 'pin';
    if (legacy) $('pin-current').removeAttribute('pattern');
    else $('pin-current').setAttribute('pattern', '[0-9]*');
    $('overlay').classList.add('open');
    $('pin-panel').classList.add('open');
    $('pin-current').focus();
}

function closePanel() {
    closeCurrencyMenu();
    $('overlay').classList.remove('open');
    $('panel').classList.remove('open');
    $('pin-panel').classList.remove('open');
    ['f-alias', 'f-number', 'f-exp', 'pin-current', 'pin-new', 'pin-confirm'].forEach(id => { $(id).value = ''; });
    updatePinHint('pin-new', 'pin-new-hint');
    resetPasswordToggles();
    document.querySelectorAll('.field.invalid').forEach(f => f.classList.remove('invalid'));
    st.editingCardId = null;
    $('panel').querySelector('h2').textContent = 'новая карта';
    $('save').querySelector('span').textContent = 'сохранить';
    $('f-cur').value = 'USD';
    $('f-cur-label').textContent = 'USD';
    document.querySelectorAll('.select-option').forEach(option => {
        option.setAttribute('aria-selected', String(option.dataset.value === 'USD'));
    });
    pick(0);
}

function positionFromDigitCount(value, count, afterSeparator = false) {
    if (count <= 0) return 0;
    let seen = 0;
    for (let i = 0; i < value.length; i++) {
        if (/\d/.test(value[i])) seen++;
        if (seen === count) {
            let position = i + 1;
            if (afterSeparator && value[position] === ' ') position++;
            return position;
        }
    }
    return value.length;
}

function countDigits(value) {
    return value.replace(/\D/g, '').length;
}

function formatCardInput(input) {
    const oldValue = input.value;
    const oldStart = input.selectionStart ?? oldValue.length;
    const oldEnd = input.selectionEnd ?? oldStart;
    const digitsBefore = countDigits(oldValue.slice(0, oldStart));
    const digitsThroughEnd = countDigits(oldValue.slice(0, oldEnd));
    const afterStartSeparator = oldValue[oldStart - 1] === ' ';
    const afterEndSeparator = oldValue[oldEnd - 1] === ' ';
    const digits = oldValue.replace(/\D/g, '').slice(0, 19);
    const formatted = digits.replace(/(.{4})(?=.)/g, '$1 ');
    input.value = formatted;
    const start = positionFromDigitCount(formatted, Math.min(digitsBefore, digits.length), afterStartSeparator);
    const end = positionFromDigitCount(formatted, Math.min(digitsThroughEnd, digits.length), afterEndSeparator);
    input.setSelectionRange(start, end);
}

$('f-number').addEventListener('keydown', event => {
    const input = event.currentTarget;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    if (start !== end) return;
    const value = input.value;
    const digits = value.replace(/\D/g, '');

    if (event.key === 'Backspace' && start > 0 && value[start - 1] === ' ') {
        event.preventDefault();
        const removeAt = countDigits(value.slice(0, start)) - 1;
        if (removeAt >= 0) {
            const nextDigits = digits.slice(0, removeAt) + digits.slice(removeAt + 1);
            input.value = fmt(nextDigits);
            const caret = positionFromDigitCount(input.value, removeAt, false);
            input.setSelectionRange(caret, caret);
        }
    } else if (event.key === 'Delete' && value[start] === ' ') {
        event.preventDefault();
        const removeAt = countDigits(value.slice(0, start));
        const nextDigits = digits.slice(0, removeAt) + digits.slice(removeAt + 1);
        input.value = fmt(nextDigits);
        const caret = positionFromDigitCount(input.value, removeAt, false);
        input.setSelectionRange(caret, caret);
    }
});

$('f-number').addEventListener('input', event => formatCardInput(event.currentTarget));

$('f-exp').addEventListener('input', e => {
    const input = e.currentTarget;
    const oldStart = input.selectionStart ?? input.value.length;
    const digitsBefore = countDigits(input.value.slice(0, oldStart));
    let value = input.value.replace(/\D/g, '').slice(0, 4);
    if (value.length > 2) value = value.slice(0, 2) + '/' + value.slice(2);
    input.value = value;
    const caret = digitsBefore > 2 ? Math.min(value.length, digitsBefore + 1) : Math.min(value.length, digitsBefore);
    input.setSelectionRange(caret, caret);
});

async function addCard() {
    const number = $('f-number').value.replace(/\D/g, '');
    const exp = $('f-exp').value;
    let bad = false;
    if (!validExp(exp)) {
        fail('f-exp', 'укажите будущий срок действия в формате мм/гг');
        bad = true;
    }
    if (number.length < 13 || !luhn(number)) {
        fail('f-number', 'укажите корректный номер карты');
        bad = true;
    }
    if (bad) return;

    const editing = st.editingCardId !== null;
    const card = editing ? st.cards.find(x => x.id === st.editingCardId) : null;
    if (editing && !card) {
        notify('карта не найдена', 'error');
        closePanel();
        return;
    }
    const previous = card ? { ...card } : null;
    const values = {
        alias: $('f-alias').value.trim() || 'карта',
        number,
        exp,
        cur: $('f-cur').value,
        color: st.color
    };
    if (card) Object.assign(card, values);
    else st.cards.push({ id: Date.now() + Math.random(), ...values, favorite: false });

    if (await safeSave(editing ? 'не удалось изменить карту' : 'не удалось сохранить карту')) {
        render();
        closePanel();
        notify(editing ? 'данные карты изменены' : 'карта добавлена', 'success');
    } else if (card && previous) {
        Object.assign(card, previous);
    } else {
        st.cards.pop();
    }
}
async function saveNewPin() {
    if (st.busy) return;
    const current = $('pin-current').value;
    const next = $('pin-new').value;
    const confirm = $('pin-confirm').value;

    if (!current) return fail('pin-current', st.credential === 'pin' ? 'введите текущий PIN-код' : 'введите текущий пароль');
    if (!/^\d{6,12}$/.test(next)) return fail('pin-new', 'новый PIN-код должен содержать от 6 до 12 цифр');
    if (next !== confirm) return fail('pin-confirm', confirm ? 'PIN-коды не совпадают' : 'повторите новый PIN-код');

    st.busy = true;
    $('pin-save').disabled = true;
    try {
        const stored = readVault();
        if (!stored) {
            notify('хранилище не найдено', 'error');
            return;
        }

        const oldSalt = fromB64(stored.salt);
        const oldIterations = stored.it || ITER;
        const oldKey = await deriveKey(current, oldSalt, oldIterations);
        try {
            await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: fromB64(stored.iv) },
                oldKey,
                fromB64(stored.data)
            );
        } catch {
            return fail('pin-current', stored.credential === 'pin' ? 'неверный текущий PIN-код' : 'неверный пароль');
        }

        const newSalt = crypto.getRandomValues(new Uint8Array(16));
        const newIv = crypto.getRandomValues(new Uint8Array(12));
        const newKey = await deriveKey(next, newSalt, ITER);
        const encrypted = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv: newIv },
            newKey,
            enc.encode(JSON.stringify(st.cards))
        );
        const nextVault = {
            v: 1,
            credential: 'pin',
            it: ITER,
            salt: toB64(newSalt),
            iv: toB64(newIv),
            data: toB64(encrypted)
        };
        localStorage.setItem(STORE, JSON.stringify(nextVault));

        st.key = newKey;
        st.salt = newSalt;
        st.it = ITER;
        st.credential = 'pin';
        closePanel();
        notify('PIN-код изменён', 'success');
        bump();
    } catch {
        notify('не удалось сохранить новый PIN-код', 'error');
    } finally {
        st.busy = false;
        $('pin-save').disabled = false;
    }
}

let wipeTimer = 0;
let wipeLabel = 'забыли PIN-код?';
$('wipe').addEventListener('click', () => {
    if (!wipeTimer) {
        $('wipe').textContent = 'нажмите, чтобы сбросить хранилище';
        wipeTimer = setTimeout(() => {
            wipeTimer = 0;
            $('wipe').textContent = wipeLabel;
        }, 4000);
        return;
    }
    clearTimeout(wipeTimer);
    wipeTimer = 0;
    $('wipe').textContent = wipeLabel;
    localStorage.removeItem(STORE);
    showLock();
    notify('хранилище удалено. можно создать новое.', 'info');
});

$('lock-submit').addEventListener('click', submit);
['pw', 'pw2'].forEach(id => $(id).addEventListener('keydown', e => {
    if (e.key === 'Enter') submit();
}));
['pin-current', 'pin-new', 'pin-confirm'].forEach(id => $(id).addEventListener('keydown', e => {
    if (e.key === 'Enter') saveNewPin();
}));
$('lock-btn').addEventListener('click', lockNow);
$('change-pin-btn').addEventListener('click', openPinPanel);
$('favorites-filter').addEventListener('click', () => {
    st.favoritesOnly = !st.favoritesOnly;
    render();
});
$('pin-save').addEventListener('click', saveNewPin);
$('pin-cancel').addEventListener('click', closePanel);
$('add-btn').addEventListener('click', event => {
    event.preventDefault();
    openPanel();
});
$('save').addEventListener('click', addCard);
$('cancel').addEventListener('click', closePanel);
$('overlay').addEventListener('click', closePanel);
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        closeCurrencyMenu();
        closePanel();
    }
});
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, bump));

buildDots();
showLock();
if (!window.crypto || !crypto.subtle) {
    $('lock-sub').textContent = 'для работы pay требуется защищённое соединение HTTPS.';
    $('lock-submit').disabled = true;
}
