(() => {
    const stack = document.querySelector('.stack');
    const previewCards = stack ? [...stack.querySelectorAll('.preview')] : [];
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!stack || reducedMotion || !window.matchMedia('(pointer: fine)').matches) return;

    stack.addEventListener('pointermove', event => {
        const rect = stack.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width - .5) * 2;
        const y = ((event.clientY - rect.top) / rect.height - .5) * 2;

        previewCards.forEach((card, index) => {
            const depth = 1 + index * .16;
            card.style.setProperty('--tilt-x', `${(-y * 7 * depth).toFixed(2)}deg`);
            card.style.setProperty('--tilt-y', `${(x * 9 * depth).toFixed(2)}deg`);
            card.style.setProperty('--lift', `${(-Math.abs(x) * 2).toFixed(2)}px`);
        });
    });

    stack.addEventListener('pointerleave', () => {
        previewCards.forEach(card => {
            card.style.setProperty('--tilt-x', '0deg');
            card.style.setProperty('--tilt-y', '0deg');
            card.style.setProperty('--lift', '0px');
        });
    });
})();

(() => {
    const items = [...document.querySelectorAll('.reveal')];
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!items.length || reduced || !('IntersectionObserver' in window)) return;

    const io = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.remove('reveal-hide');
            entry.target.classList.add('page-reveal');
            io.unobserve(entry.target);
        });
    }, { threshold: 0.15 });

    items.forEach(item => {
        item.classList.add('reveal-hide');
        io.observe(item);
    });
})();

(() => {
    const out = document.getElementById('demo-cipher');
    const btn = document.getElementById('demo-btn');
    if (!out || !btn || !window.crypto || !crypto.subtle) return;

    const sample = JSON.stringify({ alias: 'личная', number: '4242424242424242', exp: '05/28' });
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let busy = false;

    async function encrypt() {
        const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const buf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(sample));
        let s = '';
        new Uint8Array(iv).forEach(b => { s += String.fromCharCode(b); });
        new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); });
        return btoa(s);
    }

    function scramble(target) {
        return new Promise(resolve => {
            if (reduced) {
                out.textContent = target;
                resolve();
                return;
            }
            const total = 26;
            let frame = 0;
            const tick = () => {
                const done = Math.floor(target.length * frame / total);
                let text = target.slice(0, done);
                for (let i = done; i < target.length; i++) text += chars[Math.floor(Math.random() * chars.length)];
                out.textContent = text;
                frame++;
                if (frame <= total) {
                    requestAnimationFrame(tick);
                } else {
                    out.textContent = target;
                    resolve();
                }
            };
            tick();
        });
    }

    async function run() {
        if (busy) return;
        busy = true;
        btn.disabled = true;
        try {
            await scramble(await encrypt());
        } finally {
            btn.disabled = false;
            busy = false;
        }
    }

    btn.addEventListener('click', run);

    if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver(entries => {
            if (!entries[0].isIntersecting) return;
            io.disconnect();
            run();
        }, { threshold: 0.3 });
        io.observe(out);
    } else {
        run();
    }
})();

(() => {
    const items = [...document.querySelectorAll('.faq details')];
    if (!items.length) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timing = { duration: 420, easing: 'cubic-bezier(.19, 1, .22, 1)', fill: 'forwards' };

    items.forEach(details => {
        const summary = details.querySelector('summary');
        const body = details.querySelector('p');
        let target = details.open;
        let running = [];

        details.classList.toggle('is-open', target);

        const stop = () => {
            running.forEach(animation => animation.cancel());
            running = [];
        };

        summary.addEventListener('click', event => {
            event.preventDefault();
            target = !target;
            details.classList.toggle('is-open', target);

            if (reduced) {
                details.open = target;
                return;
            }

            const from = details.offsetHeight;
            stop();
            details.open = true;
            const borders = details.offsetHeight - details.clientHeight;
            const to = target ? details.offsetHeight : summary.offsetHeight + borders;

            details.style.overflow = 'hidden';
            const height = details.animate({ height: [from + 'px', to + 'px'] }, timing);
            const fade = body.animate({
                opacity: target ? [0, 1] : [1, 0],
                transform: target ? ['translateY(-8px)', 'translateY(0)'] : ['translateY(0)', 'translateY(-8px)']
            }, timing);
            running = [height, fade];

            height.onfinish = () => {
                if (running[0] !== height) return;
                details.open = target;
                details.style.overflow = '';
                stop();
            };
        });
    });
})();
