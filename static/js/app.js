function initChatPanels() {
  const shell = document.querySelector('.app-shell');
  const header = document.querySelector('.topbar');
  const chat = document.querySelector('.chat-main');
  const scrim = document.getElementById('drawer-scrim');
  const history = document.getElementById('chat-history');
  const historyToggle = document.getElementById('history-toggle');
  const narrow = window.matchMedia('(max-width: 760px)');
  const sources = document.getElementById('chat-documents');
  const anchor = document.getElementById('source-select');
  const sourceTriggers = [anchor, document.getElementById('documents-toggle')];
  let historyOpen = false;
  let sourceInvoker;

  function renderHistory() {
    shell.classList.toggle('history-drawer', historyOpen);
    history.inert = narrow.matches && !historyOpen;
    chat.inert = historyOpen;
    historyToggle.setAttribute('aria-expanded', String(historyOpen));
    scrim.hidden = !historyOpen;
  }
  function closeHistory() {
    if (!historyOpen) return;
    historyOpen = false;
    Sessions.closeMenu();
    renderHistory();
    if (narrow.matches) historyToggle.focus({preventScroll: true});
  }
  historyToggle.addEventListener('click', () => {
    if (historyOpen) return closeHistory();
    historyOpen = true;
    renderHistory();
    history.querySelector('[data-collapse-rail]').focus({preventScroll: true});
  });
  scrim.addEventListener('click', closeHistory);
  narrow.addEventListener('change', () => {
    closeHistory();
    renderHistory();
  });
  window.addEventListener('conversationselected', closeHistory);
  initWorkspaceRail(shell, closeHistory);

  function positionSources() {
    if (!sources.open) return;
    const rect = anchor.getBoundingClientRect();
    const viewport = window.visualViewport;
    const height = viewport?.scale === 1 ? viewport.height : window.innerHeight;
    const top = viewport?.scale === 1 ? viewport.offsetTop : 0;
    const width = Math.min(490, document.documentElement.clientWidth - 24);
    const left = Math.max(12, Math.min(rect.left, document.documentElement.clientWidth - width - 12));
    sources.style.setProperty('--source-left', `${left}px`);
    sources.style.setProperty('--source-top', `${rect.top - 8}px`);
    sources.style.setProperty('--source-width', `${width}px`);
    sources.style.setProperty('--source-height', `${Math.min(height - 24, rect.top - top - 20)}px`);
  }

  function openSources(invoker) {
    closeHistory();
    Sessions.closeMenu();
    sourceInvoker = invoker;
    sources.showModal();
    positionSources();
    sourceTriggers.forEach(button => button.setAttribute('aria-expanded', 'true'));
    // On touch screens, keep space for the list until the user chooses to search.
    const target = narrow.matches ? sources.querySelector('[data-close-panel]') :
      sources.querySelector('input[type="search"]');
    target.focus({preventScroll: true});
  }
  for (const trigger of sourceTriggers) trigger.addEventListener('click', () => openSources(trigger));
  sources.querySelector('[data-close-panel]').addEventListener('click', () => sources.close());
  sources.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    // The search input can otherwise consume Escape to clear its text.
    event.preventDefault();
    sources.close();
  });
  sources.addEventListener('click', event => {
    if (event.target !== sources) return;
    const rect = sources.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) sources.close();
  });
  sources.addEventListener('close', () => {
    sourceTriggers.forEach(button => button.setAttribute('aria-expanded', 'false'));
    sourceInvoker?.focus({preventScroll: true});
  });
  window.addEventListener('batch-documents-requested', () => openSources(anchor));
  window.addEventListener('resize', positionSources);
  document.querySelector('.chat-input-area').addEventListener('scroll', positionSources);
  new ResizeObserver(positionSources).observe(document.querySelector('.chat-input-area'));

  document.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') {
      if (Sessions.closeMenu(true)) event.preventDefault();
      else if (historyOpen) {
        event.preventDefault();
        closeHistory();
      }
    }
    if (!historyOpen || event.key !== 'Tab') return;
    const controls = [...document.querySelectorAll('button, a[href], select')]
      .filter(element => (history.contains(element) || header.contains(element)) &&
        !element.disabled && element.getClientRects().length);
    const first = controls[0];
    const last = controls.at(-1);
    if (!controls.includes(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  });

  // iOS can resize only the visual viewport when the keyboard opens.
  const viewport = window.visualViewport;
  if (viewport) {
    const fitViewport = () => {
      if (viewport.scale === 1) {
        shell.style.setProperty('--chat-viewport-height', `${viewport.height}px`);
      } else {
        shell.style.removeProperty('--chat-viewport-height');
      }
      positionSources();
    };
    viewport.addEventListener('resize', fitViewport);
    fitViewport();
  }
  renderHistory();
}

async function initChatHealth() {
  const chip = document.getElementById('systemHealth');
  const label = chip.querySelector('.status-label');
  const dot = document.getElementById('healthDot');
  let healthy = false;
  try {
    healthy = (await API.health()).status === 'healthy';
  } catch (_) {
    // Keep the unavailable status when the health endpoint cannot be reached.
  }
  const key = healthy ? 'chat_health_ok' : 'chat_health_error';
  label.dataset.i18n = key;
  label.textContent = I18N.t(key);
  chip.dataset.i18nTitle = key;
  chip.title = label.textContent;
  dot.classList.add(healthy ? 'dot-green' : 'dot-red');
}

function initChatBatch() {
  const dialog = document.getElementById('batch-dialog');
  if (!dialog) return;
  const button = document.getElementById('batch-upload-btn');
  const form = document.getElementById('batch-form');
  const input = document.getElementById('batch-file-input');
  const sources = document.getElementById('batch-document-list');
  const empty = document.getElementById('batch-no-documents');
  const choose = document.getElementById('batch-choose-documents');
  const run = document.getElementById('batch-run');
  const download = document.getElementById('batch-download');
  const progress = document.getElementById('batch-progress');
  const status = document.getElementById('batch-status');
  let busy = false;
  let jobDocuments = [];
  let message;
  let result;

  function render() {
    const documents = busy || result ? jobDocuments : Chat.selectedDocs;
    sources.replaceChildren(...documents.map(name => {
      const item = document.createElement('li');
      item.dir = 'auto';
      item.textContent = name;
      return item;
    }));
    sources.hidden = !documents.length;
    empty.hidden = Boolean(documents.length);
    choose.disabled = busy;
    input.disabled = busy;
    run.disabled = busy || !input.files.length || !Chat.selectedDocs.length;
    download.hidden = !result;
    form.setAttribute('aria-busy', String(busy));
    progress.hidden = !busy;
    status.hidden = !message;
    status.textContent = message ? I18N.t(message.key, message.values) : '';
    status.classList.toggle('error', message?.key === 'chat_batch_error');
  }

  function show(key, values) {
    message = {key, values};
    render();
  }

  function downloadResult() {
    const url = URL.createObjectURL(result.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Answered_${result.fileName}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  button.addEventListener('click', () => {
    render();
    dialog.showModal();
  });
  document.getElementById('batch-close').addEventListener('click', () => dialog.close());
  choose.addEventListener('click', () => {
    dialog.close();
    window.dispatchEvent(new Event('batch-documents-requested'));
  });
  input.addEventListener('change', () => {
    result = null;
    message = null;
    render();
  });
  download.addEventListener('click', downloadResult);
  window.addEventListener('languagechange', () => {
    if (dialog.open) render();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const file = input.files[0];
    if (!file || busy || !Chat.selectedDocs.length) return;

    busy = true;
    jobDocuments = Chat.selectedDocs.slice();
    result = null;
    progress.removeAttribute('value');
    show('chat_batch_processing');
    const data = new FormData();
    data.append('file', file);
    data.append('session_id', Sessions.currentSessionId || '0');
    data.append('selected_docs', JSON.stringify(jobDocuments));

    try {
      let response = await API.request('/api/mass-answer', {method: 'POST', body: data});
      if (response.status === 202) {
        const job = await API.readJSON(response);
        const options = {headers: {'X-Job-Access': job.job_access}};
        while (true) {
          await new Promise(resolve => setTimeout(resolve, 2000));
          const jobStatus = await API.readJSON(await API.request(job.status_url, options));
          if (jobStatus.total_rows) {
            progress.max = jobStatus.total_rows;
            progress.value = jobStatus.completed_rows;
            show('chat_batch_progress', {done: jobStatus.completed_rows, total: jobStatus.total_rows});
          }
          if (['failed', 'cancelled'].includes(jobStatus.status)) throw new Error();
          if (jobStatus.status === 'completed') {
            response = await API.request(jobStatus.result_url, options);
            break;
          }
        }
      }
      if (!response.ok) await API.readJSON(response);
      result = {blob: await response.blob(), fileName: file.name};
      input.value = '';
      show('chat_batch_done');
      downloadResult();
    } catch (_) {
      show('chat_batch_error');
    } finally {
      busy = false;
      render();
      if (dialog.open && document.activeElement === dialog) (result ? download : run).focus();
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  Chat.init();
  initChatPanels();
  Sessions.init();
  CategoryFilter.init();
  initChatHealth();
  initChatBatch();
});
