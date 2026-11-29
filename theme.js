(() => {
    const root = document.documentElement;
    const storageKey = 'pay_theme';
    let initialTheme = 'light';

    try {
        initialTheme = localStorage.getItem(storageKey) === 'dark' ? 'dark' : 'light';
    } catch {
        initialTheme = 'light';
    }

    root.dataset.theme = initialTheme;

    function updateButton(theme) {
        const button = document.getElementById('theme-toggle');
        if (!button) return;
        const icon = button.querySelector('i');
        if (icon) icon.className = 'bx ' + (theme === 'dark' ? 'bx-sun' : 'bx-moon');
        button.setAttribute('aria-label', theme === 'dark' ? 'включить светлую тему' : 'включить тёмную тему');
    }

    function saveTheme(theme) {
        try {
            localStorage.setItem(storageKey, theme);
        } catch {
            return;
        }
    }

    function switchTheme(theme) {
        const nextTheme = theme === 'dark' ? 'dark' : 'light';
        if (root.dataset.theme === nextTheme) return;

        const update = () => {
            root.dataset.theme = nextTheme;
            updateButton(nextTheme);
            saveTheme(nextTheme);
        };

        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const button = document.getElementById('theme-toggle');

        if (!document.startViewTransition || reduceMotion) {
            update();
            return;
        }

        if (button) button.disabled = true;
        const transition = document.startViewTransition(update);
        transition.finished.catch(() => {}).finally(() => {
            if (button) button.disabled = false;
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        updateButton(root.dataset.theme || initialTheme);
        const button = document.getElementById('theme-toggle');
        if (!button) return;

        button.addEventListener('click', () => {
            const nextTheme = root.dataset.theme === 'dark' ? 'light' : 'dark';
            switchTheme(nextTheme);
        });
    });
})();
