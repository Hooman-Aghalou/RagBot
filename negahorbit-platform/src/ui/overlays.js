import { t } from './language.js';

export class OverlaysController {
  constructor({ menuEl, contactEl, toastEl, hudFormEl, hudFpsEl, onScrollToChapter, onCloseOthers }) {
    this.menuEl = menuEl;
    this.contactEl = contactEl;
    this.toastEl = toastEl;
    this.hudFormEl = hudFormEl;
    this.hudFpsEl = hudFpsEl;
    this.onScrollToChapter = onScrollToChapter;
    this.onCloseOthers = onCloseOthers;
    this._toastTimer = null;
    this.hudForm = ['ambient-void', 0];
    this.hudFps = 60;

    this.bindEvents();
  }

  openMenu() {
    this.onCloseOthers?.();
    this.menuEl.classList.add('is-open');
  }

  openContact() {
    this.onCloseOthers?.();
    this.contactEl.classList.add('is-open');
  }

  closeAll() {
    this.menuEl.classList.remove('is-open');
    this.contactEl.classList.remove('is-open');
  }

  showToast(message, values) {
    if (!this.toastEl) return;
    this.toastMessage = [message, values];
    this.toastEl.textContent = t(message, values);
    this.toastEl.classList.add('is-shown');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toastEl.classList.remove('is-shown'), 2400);
  }

  updateHudForm(formName, chapterIndex) {
    if (!this.hudFormEl) return;
    this.hudForm = [formName, chapterIndex];
    const prefix = chapterIndex === 0 ? t('HERO ORBIT') : t('ORBIT {chapter}', { chapter: `0${chapterIndex}` });
    this.hudFormEl.textContent = `${prefix} // ${t(formName).toUpperCase()}`;
  }

  updateHudFps(fps) {
    if (!this.hudFpsEl) return;
    this.hudFps = fps;
    this.hudFpsEl.textContent = t('GPU · {fps} FPS', { fps });
  }

  updateLanguage() {
    this.updateHudForm(...this.hudForm);
    this.updateHudFps(this.hudFps);
    if (this.toastMessage) this.toastEl.textContent = t(...this.toastMessage);
  }

  bindEvents() {
    this.menuEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-menu]')) {
        this.menuEl.classList.remove('is-open');
        return;
      }
      const jumpBtn = e.target.closest('[data-jump-chapter]');
      if (jumpBtn) {
        this.menuEl.classList.remove('is-open');
        const idx = Number(jumpBtn.dataset.jumpChapter);
        setTimeout(() => this.onScrollToChapter(idx), 160);
      }
    });

    this.contactEl.addEventListener('click', (e) => {
      if (e.target.classList.contains('drawer-backdrop') || e.target.closest('[data-close-contact]')) {
        this.contactEl.classList.remove('is-open');
      }
    });

    const form = this.contactEl.querySelector('#contact-form');
    const success = this.contactEl.querySelector('#contact-success');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      success?.classList.remove('is-hidden');
      form.reset();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.closeAll();
    });
  }
}
