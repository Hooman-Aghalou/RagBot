function initWorkspaceRail(shell, closeMobile) {
    const collapse = shell.querySelector('[data-collapse-rail]');
    const expand = shell.querySelector('[data-expand-rail]');
    const mobile = window.matchMedia('(max-width: 760px)');
    const render = () => {
        shell.classList.toggle('rail-collapsed', !mobile.matches && localStorage.getItem('orbitRail') === 'collapsed');
    };
    collapse.addEventListener('click', () => {
        if (mobile.matches) return closeMobile();
        localStorage.setItem('orbitRail', 'collapsed');
        render();
        expand.focus({preventScroll: true});
    });
    expand.addEventListener('click', () => {
        localStorage.removeItem('orbitRail');
        render();
        collapse.focus({preventScroll: true});
    });
    mobile.addEventListener('change', () => {
        const railControlFocused = [collapse, expand].includes(document.activeElement);
        render();
        if (railControlFocused && mobile.matches) {
            shell.querySelector('[data-workspace-toggle="navigation"], #history-toggle')?.focus();
        }
    });
    render();
}

function initWorkspacePreferences() {
    const root = document.documentElement;
    const theme = document.querySelector('[data-workspace-theme]');
    const language = document.querySelector('[data-workspace-language]');
    const preference = window.matchMedia('(prefers-color-scheme: dark)');
    function restoreTheme() {
        const saved = localStorage.getItem('theme');
        const mode = ['light', 'dark'].includes(saved) ? saved : preference.matches ? 'dark' : 'light';
        root.dataset.theme = mode;
        document.body.classList.toggle('light-mode', mode === 'light');
        theme.setAttribute('aria-checked', String(mode === 'dark'));
        window.dispatchEvent(new Event('workspace-themechange'));
    }
    function renderLanguage() {
        const isPersian = I18N.lang === 'fa';
        language.textContent = isPersian ? 'فارسی' : 'EN';
        language.lang = isPersian ? 'fa' : 'en';
        language.title = I18N.t('language_switch');
        language.setAttribute('aria-label', language.title);
    }
    theme.addEventListener('click', () => {
        localStorage.setItem('theme', root.dataset.theme === 'dark' ? 'light' : 'dark');
        restoreTheme();
    });
    language.addEventListener('click', () => I18N.setLanguage(I18N.lang === 'fa' ? 'en' : 'fa'));
    preference.addEventListener('change', restoreTheme);
    window.addEventListener('languagechange', renderLanguage);
    restoreTheme();
    renderLanguage();
}

initWorkspacePreferences();

(() => {
    const shell = document.querySelector('.workspace-shell');
    if (!shell) return;
    const header = shell.querySelector('.workspace-topbar');
    const content = shell.querySelector('[data-workspace-content]');
    const scrim = shell.querySelector('.workspace-scrim');
    const drawers = [...shell.querySelectorAll('[data-workspace-toggle]')].map(trigger => {
        const name = trigger.dataset.workspaceToggle;
        const panel = shell.querySelector(`[data-workspace-panel="${name}"]`);
        return {
            name, trigger, panel,
            close: panel.querySelector('[data-workspace-close], [data-collapse-rail]'),
            narrow: window.matchMedia(name === 'navigation' ? '(max-width: 760px)' : '(max-width: 1020px)'),
        };
    });
    let active = null;

    function renderDrawers() {
        shell.dataset.openDrawer = active?.name || '';
        content.inert = Boolean(active);
        scrim.hidden = !active;
        for (const drawer of drawers) {
            drawer.trigger.setAttribute('aria-expanded', String(drawer === active));
            drawer.panel.inert = Boolean(active && active !== drawer) || (drawer.narrow.matches && active !== drawer);
        }
    }
    function closeDrawer() {
        if (!active) return;
        const {trigger, panel} = active;
        active = null;
        renderDrawers();
        if (trigger.getClientRects().length) trigger.focus({preventScroll: true});
        else if (panel.contains(document.activeElement) && !document.activeElement.getClientRects().length) {
            panel.querySelector('a, button:not([data-workspace-close])')?.focus({preventScroll: true});
        }
    }
    for (const drawer of drawers) {
        drawer.trigger.addEventListener('click', () => {
            if (drawer === active) {
                closeDrawer();
            } else {
                active = drawer;
                renderDrawers();
                drawer.close.focus({preventScroll: true});
            }
        });
        if (drawer.name !== 'navigation') drawer.close.addEventListener('click', closeDrawer);
        drawer.narrow.addEventListener('change', () => {
            if (active === drawer && !drawer.narrow.matches) closeDrawer();
            else renderDrawers();
        });
    }
    scrim.addEventListener('click', closeDrawer);
    shell.addEventListener('workspace-document-selected', () => {
        if (active?.name === 'documents') closeDrawer();
    });
    document.addEventListener('keydown', event => {
        if (!active || document.querySelector('dialog[open]')) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            closeDrawer();
        } else if (event.key === 'Tab') {
            const controls = [...shell.querySelectorAll('button, a[href], input, select, [tabindex]')]
                .filter(el => (active.panel.contains(el) || header.contains(el)) &&
                    !el.disabled && el.tabIndex >= 0 && el.getClientRects().length);
            const next = event.shiftKey ? controls.at(-1) : controls[0];
            const edge = event.shiftKey ? controls[0] : controls.at(-1);
            if (document.activeElement === edge || !controls.includes(document.activeElement)) {
                event.preventDefault();
                next?.focus();
            }
        }
    });
    initWorkspaceRail(shell, closeDrawer);
    renderDrawers();
})();
