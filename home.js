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
