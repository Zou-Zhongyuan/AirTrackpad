import { monitorConnection } from './connection-monitor.js';
import { GestureEngine } from './gesture-engine.js';
import { encryptSecretPayload } from './secret-crypto.js';
import {
  loadPresets,
  savePresets,
  addPreset,
  removePreset,
  resetPresets
} from './presets.js';

const STORAGE_TOKEN_KEY = 'airtrackpad_token';
const STORAGE_OVERRIDDEN_URL_TOKEN_KEY = 'airtrackpad_overridden_url_token';
const STORAGE_SETTINGS_KEY = 'airtrackpad_settings_v1';

const defaultSettings = {
  pointerSensitivity: 1.2,
  pointerAcceleration: true,
  scrollSpeed: 1.0,
  naturalScroll: true,
  naturalSpaces: true,
  dragRelayMs: 400,
  orientationLock: 'auto',
  showFeedbackPill: true,
  keepAwake: false,
  showQuickBar: true,
  quickBarCollapsed: false,
  aiAutoClose: true,
  composeSubmitEnter: true,
  secretSubmitEnter: true
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return { ...defaultSettings };
    const parsed = JSON.parse(raw);
    return { ...defaultSettings, ...parsed };
  } catch {
    return { ...defaultSettings };
  }
}

function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors in Private Browsing
  }
}

function resolveToken() {
  const params = new URLSearchParams(window.location.search);
  const urlToken = params.get('token')?.trim();
  let storedToken = '';
  let overriddenUrlToken = '';
  try {
    storedToken = localStorage.getItem(STORAGE_TOKEN_KEY)?.trim() || '';
    overriddenUrlToken = localStorage.getItem(STORAGE_OVERRIDDEN_URL_TOKEN_KEY)?.trim() || '';
  } catch {
    // Ignore storage errors
  }

  if (urlToken) {
    if (overriddenUrlToken && urlToken === overriddenUrlToken && storedToken) {
      return storedToken;
    }
    try {
      localStorage.removeItem(STORAGE_OVERRIDDEN_URL_TOKEN_KEY);
      localStorage.setItem(STORAGE_TOKEN_KEY, urlToken);
    } catch {
      // Ignore storage errors
    }
    return urlToken;
  }
  return storedToken;
}

const trackpadEl = document.getElementById('trackpad');
const statusPillEl = document.getElementById('status-pill');
const settingsBtn = document.getElementById('settings-btn');
const settingsDialog = document.getElementById('settings-dialog');
const connDotEl = document.getElementById('conn-dot');
const connLabelEl = document.getElementById('conn-label');
const connSubtitleEl = document.getElementById('conn-subtitle');
const connDetailEl = document.getElementById('conn-detail');
const reconnectBtn = document.getElementById('reconnect-btn');
const tokenBoxEl = document.getElementById('token-box');
const tokenInputEl = document.getElementById('token-input');
const saveTokenBtn = document.getElementById('save-token-btn');

const pointerSensEl = document.getElementById('pointer-sens');
const pointerSensValEl = document.getElementById('pointer-sens-val');
const pointerAccelEl = document.getElementById('pointer-accel');
const scrollSpeedEl = document.getElementById('scroll-speed');
const scrollSpeedValEl = document.getElementById('scroll-speed-val');
const naturalScrollEl = document.getElementById('natural-scroll');
const naturalSpacesEl = document.getElementById('natural-spaces');
const dragRelayEl = document.getElementById('drag-relay');
const dragRelayValEl = document.getElementById('drag-relay-val');
const orientationLockEl = document.getElementById('orientation-lock');
const showQuickBarEl = document.getElementById('show-quick-bar');
const feedbackPillEl = document.getElementById('feedback-pill');
const keepAwakeEl = document.getElementById('keep-awake');

const quickBarEl = document.getElementById('quick-bar');
const collapseBarBtn = document.getElementById('collapse-bar-btn');
const expandBarBtn = document.getElementById('expand-bar-btn');
const openAiBtn = document.getElementById('open-ai-btn');
const openKeyboardBtn = document.getElementById('open-keyboard-btn');
const openSecretBtn = document.getElementById('open-secret-btn');

const aiDialog = document.getElementById('ai-dialog');
const aiManageBtn = document.getElementById('ai-manage-btn');
const aiAutoCloseEl = document.getElementById('ai-auto-close');
const aiSlashGridEl = document.getElementById('ai-slash-grid');
const aiPhraseGridEl = document.getElementById('ai-phrase-grid');
const aiManageCardEl = document.getElementById('ai-manage-card');
const aiResetBtn = document.getElementById('ai-reset-btn');
const addPresetForm = document.getElementById('add-preset-form');
const presetLabelInput = document.getElementById('preset-label-input');
const presetTextInput = document.getElementById('preset-text-input');
const presetCategorySelect = document.getElementById('preset-category-select');
const presetSubmitCheck = document.getElementById('preset-submit-check');

const keyboardDialog = document.getElementById('keyboard-dialog');
const keyboardForm = document.getElementById('keyboard-form');
const composeInputEl = document.getElementById('compose-input');
const composeSubmitEnterEl = document.getElementById('compose-submit-enter');
const composeClearBtn = document.getElementById('compose-clear-btn');

const secretDialog = document.getElementById('secret-dialog');
const secretForm = document.getElementById('secret-form');
const secretUsernameEl = document.getElementById('secret-username');
const secretPasswordEl = document.getElementById('secret-password');
const toggleSecretVisBtn = document.getElementById('toggle-secret-vis-btn');
const secretSubmitEnterEl = document.getElementById('secret-submit-enter');
const secretSendPwBtn = document.getElementById('secret-send-pw-btn');
const secretSendBothBtn = document.getElementById('secret-send-both-btn');
const secretStatusEl = document.getElementById('secret-status');

let settings = loadSettings();
let presets = loadPresets();
let aiManageMode = false;
let token = resolveToken();
let ws = null;
let reconnectTimer = null;
let monitor = null;
let pairingRejected = false;
const stopKeyRepeats = new Set();
let reconnectDelayMs = 400;
let lastHostName = window.location.host;
let lastRttMs = null;
let pillHideTimer = null;

let wakeLockSentinel = null;
let silentKeepAwakeVideo = null;

function showPill(text) {
  if (!settings.showFeedbackPill || !text) return;
  statusPillEl.textContent = text;
  statusPillEl.classList.add('visible');
  clearTimeout(pillHideTimer);
  pillHideTimer = setTimeout(() => {
    statusPillEl.classList.remove('visible');
  }, 900);
}

function gestureLabel(ev) {
  switch (ev.t) {
    case 'click':
      if (ev.count === 2) return '双击';
      if (ev.count === 3) return '三击';
      return null;
    case 'rightClick':
      return '右键';
    case 'dragStart':
      return '三指拖动';
    case 'dragEnd':
      return '释放拖动';
    case 'lookup':
      return '查词 Look Up';
    case 'pinchBegin':
      return '双指缩放';
    case 'spread4':
      return '显示桌面';
    case 'pinch4':
      return '启动台';
    case 'swipe4':
      if (ev.dir === 'up') return '调度中心';
      if (ev.dir === 'down') return 'App Exposé';
      if (ev.dir === 'left') return ev.naturalSpaces ? '右侧桌面' : '左侧桌面';
      if (ev.dir === 'right') return ev.naturalSpaces ? '左侧桌面' : '右侧桌面';
      return null;
    case 'key':
      if (ev.key === 'enter' && Array.isArray(ev.modifiers) && ev.modifiers.includes('shift')) {
        return '⇧↵ 换行';
      }
      if (ev.key === 'slash') return '按键 /';
      if (ev.key === 'enter') return '↵ 回车';
      if (ev.key === 'escape') return '⎋ Esc';
      if (ev.key === 'tab') return '⇥ Tab';
      if (ev.key === 'backspace') return '⌫ 退格';
      if (ev.key === 'up') return '↑';
      if (ev.key === 'down') return '↓';
      return null;
    case 'typeText':
      return ev.submit ? '已发送并回车' : '已输入文本';
    default:
      return null;
  }
}

function isAnyModalOpen() {
  return Boolean(
    settingsDialog.open ||
    aiDialog.open ||
    keyboardDialog.open ||
    secretDialog.open
  );
}

function updateConnectionUI(state, detail = '') {
  connDotEl.classList.remove('ok', 'err');
  if (state === 'connected') {
    connDotEl.classList.add('ok');
    connLabelEl.textContent = '已连接';
    const rttPart = lastRttMs !== null ? ` · 延迟 ${Math.round(lastRttMs)} ms` : '';
    connSubtitleEl.textContent = `${lastHostName}${rttPart}`;
    connDetailEl.textContent = detail || `地址：${window.location.host}`;
    tokenBoxEl.hidden = true;
  } else if (state === 'unauthorized') {
    connDotEl.classList.add('err');
    connLabelEl.textContent = '配对码无效或已重置';
    connSubtitleEl.textContent = '请重新扫码或输入新配对码';
    connDetailEl.textContent = detail || 'Mac 端重置了配对码或链接未携带 Token。';
    tokenBoxEl.hidden = false;
    tokenInputEl.value = token;
  } else if (state === 'connecting') {
    connLabelEl.textContent = '正在连接…';
    connSubtitleEl.textContent = window.location.host;
    connDetailEl.textContent = detail || '等待与 Mac 建立 WebSocket 通道…';
    tokenBoxEl.hidden = !token ? false : true;
  } else {
    connDotEl.classList.add('err');
    connLabelEl.textContent = '已断开';
    connSubtitleEl.textContent = '将自动重连';
    connDetailEl.textContent = detail || `目标主机：${window.location.host}`;
    tokenBoxEl.hidden = false;
    if (document.activeElement !== tokenInputEl) {
      tokenInputEl.value = token;
    }
  }
}

function sendEvent(ev) {
  const label = gestureLabel(ev);
  if (label) {
    showPill(label);
  }
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(ev));
  }
}

const engine = new GestureEngine({
  ...settings,
  onEvent: sendEvent
});

function syncSettingsUI() {
  pointerSensEl.value = String(settings.pointerSensitivity);
  pointerSensValEl.textContent = `${Number(settings.pointerSensitivity).toFixed(2)}x`;
  pointerAccelEl.checked = Boolean(settings.pointerAcceleration);

  scrollSpeedEl.value = String(settings.scrollSpeed);
  scrollSpeedValEl.textContent = `${Number(settings.scrollSpeed).toFixed(2)}x`;
  naturalScrollEl.checked = Boolean(settings.naturalScroll);
  naturalSpacesEl.checked = Boolean(settings.naturalSpaces);

  dragRelayEl.value = String(settings.dragRelayMs);
  dragRelayValEl.textContent = settings.dragRelayMs > 0 ? `${settings.dragRelayMs} ms` : '关闭';

  orientationLockEl.value = settings.orientationLock || 'auto';
  showQuickBarEl.checked = Boolean(settings.showQuickBar);
  feedbackPillEl.checked = Boolean(settings.showFeedbackPill);
  keepAwakeEl.checked = Boolean(settings.keepAwake);

  aiAutoCloseEl.checked = Boolean(settings.aiAutoClose);
  composeSubmitEnterEl.checked = Boolean(settings.composeSubmitEnter);
  secretSubmitEnterEl.checked = Boolean(settings.secretSubmitEnter);

  const barEnabled = Boolean(settings.showQuickBar);
  const collapsed = Boolean(settings.quickBarCollapsed);
  quickBarEl.hidden = !barEnabled || collapsed;
  expandBarBtn.hidden = !barEnabled || !collapsed;
}

function applySettingsUpdate(partial) {
  settings = { ...settings, ...partial };
  saveSettings(settings);
  engine.updateOptions(settings);
  syncSettingsUI();
}

function currentViewport() {
  const apiAngle = window.screen?.orientation?.angle;
  const legacyAngle = typeof window.orientation === 'number' ? window.orientation : undefined;
  const isLandscape = window.innerWidth > window.innerHeight;
  const angle = (isLandscape && apiAngle === 0 && legacyAngle && legacyAngle !== 0)
    ? legacyAngle
    : (apiAngle ?? legacyAngle ?? 0);
  return {
    orientationLock: settings.orientationLock,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    screenAngle: angle
  };
}

function convertTouches(touchList) {
  const out = [];
  for (let i = 0; i < touchList.length; i += 1) {
    const t = touchList[i];
    out.push({ id: t.identifier, x: t.clientX, y: t.clientY });
  }
  return out;
}

trackpadEl.addEventListener(
  'touchstart',
  (e) => {
    if (isAnyModalOpen()) return;
    e.preventDefault();
    ensureKeepAwakeActive();
    engine.touchStart(
      convertTouches(e.changedTouches),
      performance.now(),
      currentViewport(),
      convertTouches(e.touches)
    );
  },
  { passive: false }
);

trackpadEl.addEventListener(
  'touchmove',
  (e) => {
    if (isAnyModalOpen()) return;
    e.preventDefault();
    engine.touchMove(
      convertTouches(e.changedTouches),
      performance.now(),
      currentViewport(),
      convertTouches(e.touches)
    );
  },
  { passive: false }
);

trackpadEl.addEventListener(
  'touchend',
  (e) => {
    if (isAnyModalOpen()) return;
    e.preventDefault();
    engine.touchEnd(
      convertTouches(e.changedTouches),
      performance.now(),
      currentViewport(),
      convertTouches(e.touches)
    );
  },
  { passive: false }
);

trackpadEl.addEventListener(
  'touchcancel',
  (e) => {
    e.preventDefault();
    engine.cancelAll();
  },
  { passive: false }
);

function attachDialogLightDismiss(dialog) {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  let pressedOutside = false;
  const isOutside = (e) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  dialog.addEventListener('pointerdown', (e) => {
    pressedOutside = isOutside(e);
  });
  dialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && isOutside(e)) {
      dialog.close();
    }
    pressedOutside = false;
  });
  dialog.addEventListener('pointercancel', () => {
    pressedOutside = false;
  });
}

[settingsDialog, aiDialog, keyboardDialog, secretDialog].forEach(attachDialogLightDismiss);

settingsBtn.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
settingsBtn.addEventListener('click', () => {
  engine.cancelAll();
  syncSettingsUI();
  if (!settingsDialog.open) {
    settingsDialog.showModal();
  }
});

// Quick bar & key strip interactions
quickBarEl.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
expandBarBtn.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });

collapseBarBtn.addEventListener('click', () => {
  applySettingsUpdate({ quickBarCollapsed: true });
});

expandBarBtn.addEventListener('click', () => {
  applySettingsUpdate({ quickBarCollapsed: false });
});

function sendKeyEvent(btn) {
  const key = btn.dataset.key;
  if (!key) return;
  const modsRaw = btn.dataset.mods || '';
  const modifiers = modsRaw ? modsRaw.split(',').map((s) => s.trim()).filter(Boolean) : [];
  sendEvent(modifiers.length ? { t: 'key', key, modifiers } : { t: 'key', key });
}

function bindQuickKeyControls(root) {
  for (const btn of root.querySelectorAll('[data-key]')) {
    if (btn.dataset.repeat === 'true') {
      let delayTimer = null;
      let repeatTimer = null;
      let handledByPointer = false;

      const clearRepeat = () => {
        clearTimeout(delayTimer);
        clearInterval(repeatTimer);
        delayTimer = null;
        repeatTimer = null;
      };

      stopKeyRepeats.add(clearRepeat);
      btn.addEventListener('pointerdown', (e) => {
        if (e.button && e.button !== 0) return;
        handledByPointer = true;
        sendKeyEvent(btn);
        clearRepeat();
        delayTimer = setTimeout(() => {
          repeatTimer = setInterval(() => sendKeyEvent(btn), 70);
        }, 380);
      });
      btn.addEventListener('pointerup', clearRepeat);
      btn.addEventListener('pointercancel', clearRepeat);
      btn.addEventListener('pointerleave', clearRepeat);
      btn.addEventListener('click', () => {
        if (handledByPointer) {
          handledByPointer = false;
          return;
        }
        sendKeyEvent(btn);
      });
    } else {
      btn.addEventListener('click', () => sendKeyEvent(btn));
    }
  }
}

bindQuickKeyControls(quickBarEl);
bindQuickKeyControls(keyboardDialog);

// AI presets dialog
function renderPresets() {
  aiSlashGridEl.innerHTML = '';
  aiPhraseGridEl.innerHTML = '';

  for (const preset of presets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-chip${preset.category === 'slash' ? ' is-slash' : ''}`;
    btn.textContent = preset.label;

    if (preset.submit) {
      const badge = document.createElement('span');
      badge.className = 'preset-badge';
      badge.textContent = '↵';
      btn.appendChild(badge);
    }

    if (aiManageMode) {
      const del = document.createElement('span');
      del.className = 'preset-del';
      del.textContent = '×';
      del.setAttribute('aria-label', `删除 ${preset.label}`);
      btn.appendChild(del);
    }

    btn.addEventListener('click', () => {
      if (aiManageMode) {
        presets = removePreset(presets, preset.id);
        savePresets(presets);
        renderPresets();
        return;
      }

      if (preset.text === '/' && !preset.submit) {
        sendEvent({ t: 'key', key: 'slash' });
      } else {
        sendEvent({ t: 'typeText', text: preset.text, submit: Boolean(preset.submit) });
      }

      if (settings.aiAutoClose && aiDialog.open) {
        aiDialog.close();
      }
    });

    if (preset.category === 'slash') {
      aiSlashGridEl.appendChild(btn);
    } else {
      aiPhraseGridEl.appendChild(btn);
    }
  }
}

openAiBtn.addEventListener('click', () => {
  engine.cancelAll();
  aiManageMode = false;
  aiManageBtn.textContent = '管理';
  aiManageCardEl.hidden = true;
  renderPresets();
  if (!aiDialog.open) {
    aiDialog.showModal();
  }
});

aiManageBtn.addEventListener('click', () => {
  aiManageMode = !aiManageMode;
  aiManageBtn.textContent = aiManageMode ? '完成管理' : '管理';
  aiManageCardEl.hidden = !aiManageMode;
  renderPresets();
});

aiAutoCloseEl.addEventListener('change', () => {
  applySettingsUpdate({ aiAutoClose: aiAutoCloseEl.checked });
});

addPresetForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const label = presetLabelInput.value.trim();
  const text = presetTextInput.value;
  if (!text) return;
  presets = addPreset(presets, {
    label,
    text,
    submit: presetSubmitCheck.checked,
    category: presetCategorySelect.value
  });
  savePresets(presets);
  presetLabelInput.value = '';
  presetTextInput.value = '';
  renderPresets();
});

aiResetBtn.addEventListener('click', () => {
  presets = resetPresets();
  renderPresets();
});

// Keyboard / Voice dictation dialog
openKeyboardBtn.addEventListener('click', () => {
  engine.cancelAll();
  syncSettingsUI();
  if (!keyboardDialog.open) {
    keyboardDialog.showModal();
    composeInputEl.focus();
  }
});

composeSubmitEnterEl.addEventListener('change', () => {
  applySettingsUpdate({ composeSubmitEnter: composeSubmitEnterEl.checked });
});

composeClearBtn.addEventListener('click', () => {
  composeInputEl.value = '';
  composeInputEl.focus();
});

keyboardForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = composeInputEl.value;
  if (!text) return;
  sendEvent({ t: 'typeText', text, submit: Boolean(settings.composeSubmitEnter) });
  composeInputEl.value = '';
});

// Encrypted password autofill dialog
function setSecretStatus(text, kind = '') {
  secretStatusEl.textContent = text;
  secretStatusEl.classList.remove('ok', 'err');
  if (kind) {
    secretStatusEl.classList.add(kind);
  }
}

function updateSecretButtons() {
  const hasPassword = secretPasswordEl.value.length > 0;
  const hasUser = secretUsernameEl.value.trim().length > 0;
  secretSendPwBtn.disabled = !hasPassword;
  secretSendBothBtn.disabled = !(hasPassword && hasUser);
}

function wipeSecretForm(keepStatus = false) {
  secretUsernameEl.value = '';
  secretPasswordEl.value = '';
  secretPasswordEl.type = 'password';
  toggleSecretVisBtn.textContent = '显示';
  toggleSecretVisBtn.setAttribute('aria-pressed', 'false');
  if (!keepStatus) {
    setSecretStatus('');
  }
  updateSecretButtons();
}

function sendEncryptedSecret({ includeUsername }) {
  const password = secretPasswordEl.value;
  if (!password) {
    setSecretStatus('请先填充或输入密码', 'err');
    secretPasswordEl.focus();
    return;
  }
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    setSecretStatus('尚未连接 Mac，请先确认连接状态', 'err');
    return;
  }
  if (!token) {
    setSecretStatus('缺少配对 Token，请重新扫码连接', 'err');
    return;
  }

  try {
    const username = includeUsername ? secretUsernameEl.value.trim() : '';
    const envelope = encryptSecretPayload(
      {
        username,
        text: password,
        submit: Boolean(settings.secretSubmitEnter)
      },
      token
    );
    ws.send(JSON.stringify(envelope));
    wipeSecretForm(true);
    setSecretStatus('已加密发送，正在键入 Mac…');
  } catch (err) {
    setSecretStatus(`加密失败：${err.message || '未知错误'}`, 'err');
  }
}

openSecretBtn.addEventListener('click', () => {
  engine.cancelAll();
  syncSettingsUI();
  wipeSecretForm(false);
  if (!secretDialog.open) {
    secretDialog.showModal();
    secretPasswordEl.focus();
  }
});

secretUsernameEl.addEventListener('input', updateSecretButtons);
secretPasswordEl.addEventListener('input', updateSecretButtons);

toggleSecretVisBtn.addEventListener('click', () => {
  const showing = secretPasswordEl.type === 'text';
  secretPasswordEl.type = showing ? 'password' : 'text';
  toggleSecretVisBtn.textContent = showing ? '显示' : '隐藏';
  toggleSecretVisBtn.setAttribute('aria-pressed', showing ? 'false' : 'true');
});

secretSubmitEnterEl.addEventListener('change', () => {
  applySettingsUpdate({ secretSubmitEnter: secretSubmitEnterEl.checked });
});

secretForm.addEventListener('submit', (e) => {
  e.preventDefault();
  sendEncryptedSecret({ includeUsername: false });
});

secretSendBothBtn.addEventListener('click', () => {
  sendEncryptedSecret({ includeUsername: true });
});

secretDialog.addEventListener('close', () => {
  wipeSecretForm(false);
});

pointerSensEl.addEventListener('input', () => {
  applySettingsUpdate({ pointerSensitivity: parseFloat(pointerSensEl.value) });
});
pointerAccelEl.addEventListener('change', () => {
  applySettingsUpdate({ pointerAcceleration: pointerAccelEl.checked });
});
scrollSpeedEl.addEventListener('input', () => {
  applySettingsUpdate({ scrollSpeed: parseFloat(scrollSpeedEl.value) });
});
naturalScrollEl.addEventListener('change', () => {
  applySettingsUpdate({ naturalScroll: naturalScrollEl.checked });
});
naturalSpacesEl.addEventListener('change', () => {
  applySettingsUpdate({ naturalSpaces: naturalSpacesEl.checked });
});
dragRelayEl.addEventListener('input', () => {
  applySettingsUpdate({ dragRelayMs: parseInt(dragRelayEl.value, 10) });
});
orientationLockEl.addEventListener('change', () => {
  applySettingsUpdate({ orientationLock: orientationLockEl.value });
});
showQuickBarEl.addEventListener('change', () => {
  applySettingsUpdate({ showQuickBar: showQuickBarEl.checked });
});
feedbackPillEl.addEventListener('change', () => {
  applySettingsUpdate({ showFeedbackPill: feedbackPillEl.checked });
});
keepAwakeEl.addEventListener('change', () => {
  applySettingsUpdate({ keepAwake: keepAwakeEl.checked });
  if (settings.keepAwake) {
    ensureKeepAwakeActive();
  } else {
    releaseKeepAwake();
  }
});

reconnectBtn.addEventListener('click', () => {
  reconnectNow();
});

saveTokenBtn.addEventListener('click', () => {
  const candidate = tokenInputEl.value.trim();
  if (!candidate) return;
  token = candidate;
  const urlToken = new URLSearchParams(window.location.search).get('token')?.trim() || '';
  try {
    if (urlToken && urlToken !== candidate) {
      localStorage.setItem(STORAGE_OVERRIDDEN_URL_TOKEN_KEY, urlToken);
    } else {
      localStorage.removeItem(STORAGE_OVERRIDDEN_URL_TOKEN_KEY);
    }
    localStorage.setItem(STORAGE_TOKEN_KEY, token);
  } catch {
    // Ignore storage errors
  }
  reconnectNow();
});

async function ensureKeepAwakeActive() {
  if (!settings.keepAwake || document.visibilityState !== 'visible') return;

  if ('wakeLock' in navigator && !wakeLockSentinel) {
    try {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockSentinel = null;
      });
      return;
    } catch {
      // Fallback below when user opted in
    }
  }

  if (!wakeLockSentinel && !silentKeepAwakeVideo) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 2;
      canvas.height = 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, 2, 2);
      }
      if (typeof canvas.captureStream === 'function') {
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.loop = true;
        video.srcObject = canvas.captureStream(1);
        silentKeepAwakeVideo = video;
        await video.play();
      }
    } catch {
      silentKeepAwakeVideo = null;
    }
  }
}

function releaseKeepAwake() {
  if (wakeLockSentinel) {
    wakeLockSentinel.release().catch(() => {});
    wakeLockSentinel = null;
  }
  if (silentKeepAwakeVideo) {
    try {
      silentKeepAwakeVideo.pause();
      silentKeepAwakeVideo.srcObject = null;
    } catch {
      // Ignore cleanup errors
    }
    silentKeepAwakeVideo = null;
  }
}

function releaseInputs() {
  for (const stop of stopKeyRepeats) stop();
  engine.cancelAll();
}

function closeConnection() {
  clearTimeout(reconnectTimer);
  monitor?.stop();
  monitor = null;
  releaseInputs();
  const previous = ws;
  ws = null;
  if (previous) {
    previous.onopen = previous.onmessage = previous.onerror = previous.onclose = null;
    previous.close();
  }
}

function scheduleReconnect() {
  clearTimeout(reconnectTimer);
  const delay = reconnectDelayMs;
  reconnectDelayMs = Math.min(5000, Math.round(reconnectDelayMs * 1.8));
  reconnectTimer = setTimeout(() => {
    connectWebSocket();
  }, delay);
}

function reconnectNow() {
  pairingRejected = false;
  reconnectDelayMs = 400;
  connectWebSocket();
}

function connectWebSocket() {
  closeConnection();
  if (document.visibilityState === 'hidden' || pairingRejected) return;

  if (!token) {
    updateConnectionUI('unauthorized', 'URL 中缺少配对 Token，请使用 Mac 菜单栏二维码重新打开。');
    return;
  }

  updateConnectionUI('connecting');
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
  const socket = new WebSocket(url);
  ws = socket;
  monitor = monitorConnection({
    sendPing() {
      if (ws === socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ t: 'ping', ts: performance.now() }));
      }
    },
    onTimeout() {
      if (ws !== socket) return;
      closeConnection();
      updateConnectionUI('disconnected', 'Mac 响应超时，正在重连…');
      if (document.visibilityState === 'visible') scheduleReconnect();
    },
  });

  socket.onopen = () => {
    if (ws !== socket) return;
    reconnectDelayMs = 400;
    lastRttMs = null;
    updateConnectionUI('connected');
    monitor.opened();
    showPill('已连接 Mac');
  };

  socket.onmessage = (event) => {
    if (ws !== socket) return;
    try {
      const msg = JSON.parse(event.data);
      if (msg.t === 'pong' && typeof msg.ts === 'number') {
        monitor.pong();
        lastRttMs = Math.max(0, performance.now() - msg.ts);
        if (settingsDialog.open) {
          updateConnectionUI('connected');
        }
      } else if (msg.t === 'hello' && msg.host) {
        lastHostName = msg.host;
        updateConnectionUI('connected');
      } else if (msg.t === 'secretAck') {
        if (msg.ok) {
          setSecretStatus('已安全键入 Mac', 'ok');
          showPill('已加密键入密码');
          if (secretDialog.open) {
            setTimeout(() => {
              if (secretDialog.open) secretDialog.close();
            }, 450);
          }
        } else {
          setSecretStatus(msg.message || 'Mac 校验失败，请重试', 'err');
        }
      }
    } catch {
      // Ignore malformed server payload
    }
  };

  socket.onerror = () => {
    // Wait for onclose to trigger reconnect
  };

  socket.onclose = (event) => {
    if (ws !== socket) return;
    closeConnection();
    if (event.code === 4001) {
      pairingRejected = true;
      updateConnectionUI('unauthorized', 'Mac 已重置配对码，请扫描新二维码或输入新配对码。');
      return;
    }
    updateConnectionUI('disconnected');
    if (document.visibilityState === 'visible') {
      scheduleReconnect();
    }
  };
}

function suspend() {
  closeConnection();
  releaseKeepAwake();
}

function resume() {
  if (document.visibilityState !== 'visible') return;
  ensureKeepAwakeActive();
  if (!ws && !pairingRejected) connectWebSocket();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') suspend();
  else resume();
});
window.addEventListener('pagehide', suspend);
window.addEventListener('pageshow', (event) => {
  if (event.persisted) resume();
});
window.addEventListener('online', () => {
  if (!pairingRejected) reconnectNow();
});

syncSettingsUI();
connectWebSocket();
