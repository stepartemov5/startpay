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
const st = { key: null, salt: null, it: ITER, cards: [], color: 0, idle: null, busy: false, credential: 'pin', editingId: null };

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
        ? (creating ? 'создаём...' : 'проверяем...')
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

const COMMON_PINS = new Set(['123123', '112233', '123321', '159753', '147258', '258369', '147258369', '123654', '456123', '789456', '102030', '101010', '696969', '142536', '135790', '246810', '112358']);

function longestRun(pin) {
    let best = 1;
    let up = 1;
    let down = 1;
    for (let i = 1; i < pin.length; i++) {
        const step = (Number(pin[i]) - Number(pin[i - 1]) + 10) % 10;
        up = step === 1 ? up + 1 : 1;
        down = step === 9 ? down + 1 : 1;
        best = Math.max(best, up, down);
    }
    return best;
}

function isDateLike(pin) {
    if (pin.length !== 8) return false;
    const valid = (day, month, year) => year >= 1900 && year <= 2099 && month >= 1 && month <= 12 && day >= 1 && day <= 31;
    return valid(Number(pin.slice(0, 2)), Number(pin.slice(2, 4)), Number(pin.slice(4)))
        || valid(Number(pin.slice(6)), Number(pin.slice(4, 6)), Number(pin.slice(0, 4)));
}

function analyzePin(pin) {
    const length = pin.length;
    if (length === 0) return { level: 0, weak: false, text: PIN_HINTS[0] };
    if (length < 6) return { level: 0, weak: false, text: PIN_HINTS[1] };

    const steps = [];
    for (let i = 1; i < length; i++) steps.push((Number(pin[i]) - Number(pin[i - 1]) + 10) % 10);

    if (steps.every(step => step === 1) || steps.every(step => step === 9)) {
        return { level: 0, weak: true, text: 'слишком простой PIN-код: цифры идут подряд.' };
    }
    for (let size = 1; size <= length / 2; size++) {
        if (length % size === 0 && pin === pin.slice(0, size).repeat(length / size)) {
            return { level: 0, weak: true, text: 'слишком простой PIN-код: цифры повторяются.' };
        }
    }
    if (length % 2 === 0 && [...pin].every((digit, i) => digit === pin[i - (i % 2)])) {
        return { level: 0, weak: true, text: 'слишком простой PIN-код: цифры повторяются парами.' };
    }
    if (pin === [...pin].reverse().join('') || COMMON_PINS.has(pin)) {
        return { level: 0, weak: true, text: 'слишком простой PIN-код: такие коды подбирают первыми.' };
    }
    if (isDateLike(pin)) return { level: 0, weak: true, text: 'PIN-код похож на дату: её легко угадать.' };
    if (new Set(pin).size <= 2) return { level: 0, weak: true, text: 'слишком мало разных цифр в PIN-коде.' };
    if (longestRun(pin) >= 5) return { level: 1, weak: true, text: 'в PIN-коде есть длинная цепочка цифр подряд.' };

    let level = length >= 10 ? 3 : length >= 8 ? 2 : 1;
    if (new Set(pin).size < 4) level = 1;
    return { level, weak: false, text: PIN_HINTS[level + 1] };
}

function updatePinHint(inputId, hintId) {
    const result = analyzePin($(inputId).value);
    const hint = $(hintId);
    hint.dataset.level = String(result.level);
    hint.dataset.weak = String(result.weak);
    hint.querySelector('p').textContent = result.text;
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
    if (!st.cards.length) {
        const box = el('div', 'empty');
        box.append(el('i', 'bx bx-credit-card'), el('p', '', 'пока нет сохранённых карт'));
        list.appendChild(box);
        return;
    }
    st.cards.forEach(c => list.appendChild(cardEl(c)));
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

    const edit = el('button', 'mini mini-icon');
    edit.type = 'button';
    edit.title = 'изменить карту';
    edit.setAttribute('aria-label', 'изменить карту');
    edit.append(el('i', 'bx bx-edit'));
    edit.addEventListener('click', () => openPanel(c));
    const del = mini('bx-trash', 'удалить');
    const top = el('div', 'card-top');
    top.append(alias, edit, del);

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

    let armed = 0;
    del.addEventListener('click', async () => {
        if (!armed) {
            del.querySelector('span').textContent = 'точно удалить?';
            armed = setTimeout(() => {
                armed = 0;
                del.querySelector('span').textContent = 'удалить';
            }, 3000);
            return;
        }
        clearTimeout(armed);
        const previousCards = st.cards;
        st.cards = st.cards.filter(x => x.id !== c.id);
        if (await safeSave('не удалось удалить карту')) {
            render();
            notify('карта удалена', 'success');
        } else {
            st.cards = previousCards;
            render();
        }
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
    const active = menu.querySelector('[aria-selected="true"]');
    menu.scrollTop = active ? Math.max(0, active.offsetTop - 6) : 0;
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
        setCurrency(option.dataset.value);
        closeCurrencyMenu();
    });
});

document.addEventListener('pointerdown', event => {
    if (!$('currency-select').contains(event.target)) closeCurrencyMenu();
});

function setCurrency(value) {
    $('f-cur').value = value;
    $('f-cur-label').textContent = value;
    document.querySelectorAll('.select-option').forEach(option => {
        option.setAttribute('aria-selected', String(option.dataset.value === value));
    });
}

function openPanel(card = null) {
    closePanel();
    if (card) {
        st.editingId = card.id;
        $('panel-title').textContent = 'изменить карту';
        $('f-alias').value = card.alias;
        $('f-number').value = fmt(card.number);
        $('f-exp').value = card.exp;
        setCurrency(card.cur);
        pick(card.color ?? 0);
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
    setCurrency('USD');
    pick(0);
    st.editingId = null;
    $('panel-title').textContent = 'новая карта';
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

async function saveCard() {
    const number = $('f-number').value.replace(/\D/g, '');
    const exp = $('f-exp').value;
    const existing = st.editingId === null ? null : st.cards.find(c => c.id === st.editingId);
    const expUnchanged = Boolean(existing) && existing.exp === exp;
    let bad = false;
    if (!expUnchanged && !validExp(exp)) {
        fail('f-exp', 'укажите будущий срок действия в формате мм/гг');
        bad = true;
    }
    if (number.length < 13 || !luhn(number)) {
        fail('f-number', 'укажите корректный номер карты');
        bad = true;
    }
    if (bad) return;
    const alias = $('f-alias').value.trim() || 'карта';
    if (existing) {
        const previous = { ...existing };
        Object.assign(existing, { alias, number, exp, cur: $('f-cur').value, color: st.color });
        if (await safeSave('не удалось сохранить изменения')) {
            render();
            closePanel();
            notify('изменения сохранены', 'success');
        } else {
            Object.assign(existing, previous);
        }
        return;
    }
    const card = {
        id: Date.now() + Math.random(),
        alias,
        number,
        exp,
        cur: $('f-cur').value,
        color: st.color
    };
    st.cards.push(card);
    if (await safeSave('не удалось сохранить карту')) {
        render();
        closePanel();
        notify('карта добавлена', 'success');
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
$('pin-save').addEventListener('click', saveNewPin);
$('pin-cancel').addEventListener('click', closePanel);
$('add-btn').addEventListener('click', () => openPanel());
$('save').addEventListener('click', saveCard);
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
