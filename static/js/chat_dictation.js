class ChatDictation {
  // Keep provider traffic out of the RagBot CSRF and session-expiration transport.
  static #fetch = window.fetch.bind(window);
  static #sampleRate = 16_000;
  static #healthInterval = 30_000;
  static #recordingLimit = 45_000;
  static #recordingFinalizeTimeout = 3_000;
  static #microphoneErrors = new Map([
    ['NotAllowedError', 'dictation_denied'],
    ['SecurityError', 'dictation_denied'],
    ['NotFoundError', 'dictation_microphone_missing'],
    ['NotReadableError', 'dictation_microphone_unavailable'],
    ['AbortError', 'dictation_microphone_unavailable'],
  ]);

  constructor(chat, mic) {
    this.chat = chat;
    this.mic = mic;
    this.cancelButton = document.getElementById('dictationCancel');
    this.status = document.getElementById('dictationStatus');
    this.origin = mic.dataset.asrOrigin;
    this.message = '';
    this.unavailableReason = '';
    this.ready = false;
    this.operation = null;
    this.healthCheck = null;
    this.lastHealthCheck = -Infinity;

    window.addEventListener('languagechange', () => this.render());
    if (this.origin) {
      if (window.isSecureContext && navigator.mediaDevices?.getUserMedia &&
          window.MediaRecorder?.isTypeSupported && window.OfflineAudioContext) {
        this.mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus',
          'audio/mp4', 'audio/webm', 'audio/ogg'].find(type => MediaRecorder.isTypeSupported(type));
      }
      if (!this.mimeType) this.unavailableReason = 'dictation_browser_unavailable';
    }
    this.render();
    if (!this.mimeType) return;

    this.mic.addEventListener('click', () => {
      if (this.operation?.phase === 'recording') this.stop();
      else this.start();
    });
    this.cancelButton.addEventListener('click', () => this.finish('dictation_cancelled', true));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.checkHealth();
      } else if (this.operation?.phase === 'permission' || this.operation?.stream) {
        this.cancel();
      }
    });
    window.addEventListener('pagehide', () => {
      this.cancel();
      this.healthCheck?.abort();
      this.healthCheck = null;
      this.ready = false;
      this.render();
      clearInterval(this.healthTimer);
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) this.startHealthPolling();
    });
    this.startHealthPolling();
  }

  startHealthPolling() {
    this.lastHealthCheck = -Infinity;
    this.checkHealth();
    this.healthTimer = setInterval(() => this.checkHealth(), ChatDictation.#healthInterval);
  }

  async checkHealth() {
    const now = performance.now();
    if (document.visibilityState !== 'visible' || this.healthCheck ||
        now - this.lastHealthCheck < ChatDictation.#healthInterval) return;
    this.lastHealthCheck = now;
    const controller = new AbortController();
    this.healthCheck = controller;
    let ready = false;
    try {
      const path = this.origin === '/' ? '/api/asr/health' : '/api/health';
      const {data} = await this.fetchJson(path, {}, 3_000, controller, async response => {
        const body = (await response.text()).trim();
        if (!body) return {};
        if (['ok', 'healthy', 'ready'].includes(body.toLowerCase())) return {status: body.toLowerCase()};
        return JSON.parse(body);
      });
      ready = Boolean(data && typeof data === 'object' && !Array.isArray(data) &&
        (!Object.hasOwn(data, 'status') || ['ok', 'healthy', 'ready'].includes(data.status) ||
          (data.status === 'degraded' && data.model_loaded === true)) &&
        (!Object.hasOwn(data, 'model_loaded') || data.model_loaded === true) &&
        (!Object.hasOwn(data, 'ready') || data.ready === true));
    } catch {
      // Readiness is advisory. Typing and uploads remain available.
    } finally {
      if (this.healthCheck === controller) {
        this.healthCheck = null;
        this.ready = ready;
        this.unavailableReason = ready ? '' : 'dictation_service_unavailable';
        this.render();
      }
    }
  }

  async fetchJson(path, options, timeout, controller, parse = response => response.json()) {
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const localRelay = this.origin === '/';
      const fetchRequest = localRelay ? window.fetch.bind(window) : ChatDictation.#fetch;
      const response = await fetchRequest(localRelay ? path : this.origin + path, {
        ...options,
        mode: localRelay ? 'same-origin' : 'cors',
        credentials: localRelay ? 'same-origin' : 'omit',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
      const data = response.ok ? await parse(response) : null;
      if (controller.signal.aborted) throw controller.signal.reason;
      return {status: response.status, data};
    } finally {
      clearTimeout(timer);
    }
  }

  render() {
    const phase = this.operation?.phase;
    const recording = phase === 'recording';
    this.mic.disabled = !recording && (!this.ready || this.chat.isLocked || this.chat.isSending || Boolean(phase));
    this.mic.dataset.phase = phase || '';
    this.mic.setAttribute('aria-busy', String(phase === 'transcribing'));
    this.mic.setAttribute('aria-pressed', String(recording));
    this.cancelButton.hidden = !phase;
    const label = I18N.t(recording ? 'dictation_stop' : this.chat.isLocked && this.origin ? 'lock_placeholder' :
      this.ready ? 'dictation_start' : 'dictation_unavailable');
    this.mic.setAttribute('aria-label', label);
    this.mic.title = label;
    const reason = this.message || (this.chat.isLocked ? '' : this.unavailableReason);
    const status = reason ? I18N.t(reason) : '';
    if (this.status.textContent !== status) this.status.textContent = status;
  }

  async start() {
    if (this.mic.disabled || document.visibilityState !== 'visible') return;
    const operation = {phase: 'permission', chunks: []};
    this.operation = operation;
    this.message = 'dictation_permission';
    const restoreFocus = document.activeElement === this.mic;
    this.render();
    if (restoreFocus) this.cancelButton.focus();

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio: true});
    } catch (error) {
      if (this.operation === operation) {
        const message = ChatDictation.#microphoneErrors.get(error?.name) || 'dictation_capture_error';
        this.finish(message, true);
      }
      return;
    }
    if (this.operation !== operation) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    operation.stream = stream;
    try {
      const recorder = new MediaRecorder(stream, {mimeType: this.mimeType});
      operation.recorder = recorder;
      recorder.addEventListener('dataavailable', ({data}) => {
        if (this.operation === operation && data.size) operation.chunks.push(data);
      });
      recorder.addEventListener('stop', () => this.transcribe(operation));
      recorder.addEventListener('error', () => {
        if (this.operation === operation) this.finish('dictation_capture_error', true);
      });
      recorder.start();
      operation.phase = 'recording';
      operation.startedAt = performance.now();
      operation.recordingTimer = setTimeout(() => this.stop(), ChatDictation.#recordingLimit);
      this.message = 'dictation_recording';
      this.render();
      if (restoreFocus && document.activeElement === this.cancelButton) this.mic.focus();
    } catch {
      this.finish('dictation_capture_error', true);
    }
  }

  stop() {
    const operation = this.operation;
    if (operation?.phase !== 'recording') return;
    if (performance.now() - operation.startedAt >= 60_000 || operation.recorder.state === 'inactive') {
      this.finish('dictation_capture_error', true);
      return;
    }
    operation.phase = 'transcribing';
    this.message = 'dictation_transcribing';
    const moveFocus = document.activeElement === this.mic;
    clearTimeout(operation.recordingTimer);
    try {
      // Keep the audio track live until the recorder has flushed its final data.
      operation.recorder.stop();
    } catch {
      this.finish('dictation_capture_error', true);
      return;
    }
    operation.finalizationTimer = setTimeout(() => {
      if (this.operation === operation) this.finish('dictation_capture_error', true);
    }, ChatDictation.#recordingFinalizeTimeout);
    this.render();
    if (moveFocus) this.cancelButton.focus();
  }

  releaseMicrophone(operation) {
    clearTimeout(operation.recordingTimer);
    clearTimeout(operation.finalizationTimer);
    operation.stream?.getTracks().forEach(track => track.stop());
    operation.stream = null;
  }

  async encodeWav(recording) {
    const sampleRate = ChatDictation.#sampleRate;
    const context = new OfflineAudioContext(1, 1, sampleRate);
    const audio = await context.decodeAudioData(await recording.arrayBuffer());
    const samples = audio.getChannelData(0);
    const dataSize = samples.length * 2;
    const header = new DataView(new ArrayBuffer(44 + dataSize));
    header.setUint32(0, 0x52494646); // RIFF
    header.setUint32(4, 36 + dataSize, true);
    header.setUint32(8, 0x57415645); // WAVE
    header.setUint32(12, 0x666d7420); // fmt
    header.setUint32(16, 16, true);
    header.setUint16(20, 1, true); // PCM
    header.setUint16(22, 1, true);
    header.setUint32(24, sampleRate, true);
    header.setUint32(28, sampleRate * 2, true);
    header.setUint16(32, 2, true);
    header.setUint16(34, 16, true);
    header.setUint32(36, 0x64617461); // data
    header.setUint32(40, dataSize, true);
    for (let index = 0; index < samples.length; index++) {
      const sample = Math.max(-1, Math.min(1, samples[index]));
      header.setInt16(44 + index * 2, sample * (sample < 0 ? 32768 : 32767), true);
    }
    return new Blob([header], {type: 'audio/wav'});
  }

  async transcribe(operation) {
    if (this.operation !== operation) return;
    if (operation.phase !== 'transcribing') {
      this.finish('dictation_capture_error', true);
      return;
    }
    this.releaseMicrophone(operation);
    if (!operation.chunks.length) {
      this.finish('dictation_empty_recording', true);
      return;
    }
    const recording = new Blob(operation.chunks);
    operation.chunks.length = 0;
    let wav;
    try {
      wav = await this.encodeWav(recording);
    } catch {
      if (this.operation === operation) this.finish('dictation_capture_error', true);
      return;
    }
    if (this.operation !== operation) return;

    const form = new FormData();
    form.append('file', wav, 'dictation.wav');
    const controller = new AbortController();
    operation.controller = controller;
    try {
      const {status, data} = await this.fetchJson('/api/asr/only', {method: 'POST', body: form}, 30_000, controller);
      if (this.operation !== operation) return;
      const transcript = typeof data?.text === 'string' ? data.text.trim() : '';
      if (status === 429) {
        this.finish('dictation_busy', true);
      } else if (status < 200 || status >= 300 || typeof data?.text !== 'string') {
        this.finish('dictation_error', true);
      } else if (!transcript) {
        this.finish('dictation_empty', true);
      } else {
        const draft = this.chat.textarea.value;
        this.chat.textarea.value = draft + (draft && !/\s$/.test(draft) ? ' ' : '') + transcript;
        this.chat.textarea.dispatchEvent(new Event('input'));
        this.finish('dictation_added', true);
      }
    } catch {
      if (this.operation === operation) {
        this.finish(controller.signal.aborted ? 'dictation_timeout' : 'dictation_error', true);
      }
    }
  }

  cancel() {
    this.finish('');
  }

  finish(message, restoreFocus = false) {
    const operation = this.operation;
    const moveFocus = restoreFocus && [this.mic, this.cancelButton].includes(document.activeElement);
    this.operation = null;
    this.message = message;
    if (operation) {
      this.releaseMicrophone(operation);
      operation.chunks.length = 0;
      operation.controller?.abort();
    }
    this.render();
    if (moveFocus) (this.mic.disabled ? this.chat.textarea : this.mic).focus();
  }
}
