export const STORAGE_PRESETS_KEY = 'airtrackpad_ai_presets_v1';

export const DEFAULT_AI_PRESETS = Object.freeze([
  { id: 'slash-bare', label: '/', text: '/', submit: false, category: 'slash' },
  { id: 'slash-plan', label: '/plan', text: '/plan ', submit: false, category: 'slash' },
  { id: 'slash-compact', label: '/compact', text: '/compact', submit: true, category: 'slash' },
  { id: 'slash-goal', label: '/goal', text: '/goal ', submit: false, category: 'slash' },
  { id: 'slash-boost', label: '/boost', text: '/boost ', submit: false, category: 'slash' },
  { id: 'slash-grill', label: '/grill-me', text: '/grill-me', submit: true, category: 'slash' },
  { id: 'slash-teamwork', label: '/teamwork', text: '/teamwork ', submit: false, category: 'slash' },
  { id: 'slash-learn', label: '/learn', text: '/learn', submit: true, category: 'slash' },
  { id: 'phrase-continue', label: '继续', text: '继续', submit: true, category: 'phrase' },
  { id: 'phrase-confirm', label: '确认执行', text: '确认，按这个方案执行', submit: true, category: 'phrase' },
  { id: 'phrase-fix', label: '修复报错', text: '检查并修复刚才的报错', submit: true, category: 'phrase' },
  { id: 'phrase-explain', label: '先解释', text: '先别改代码，给我解释一下', submit: true, category: 'phrase' },
  { id: 'phrase-summary', label: '总结进度', text: '总结一下当前进度', submit: true, category: 'phrase' }
]);

export function cloneDefaultPresets() {
  return DEFAULT_AI_PRESETS.map((item) => ({ ...item }));
}

export function normalizePreset(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const text = typeof raw.text === 'string' ? raw.text : '';
  if (!text) return null;
  const label = typeof raw.label === 'string' && raw.label.trim()
    ? raw.label.trim()
    : text.trim().slice(0, 18);
  const category = raw.category === 'slash' || (!raw.category && text.startsWith('/'))
    ? 'slash'
    : 'phrase';
  const id = typeof raw.id === 'string' && raw.id.trim()
    ? raw.id.trim()
    : `custom-${index}-${label}`;
  return {
    id,
    label,
    text,
    submit: Boolean(raw.submit),
    category
  };
}

export function loadPresets(storage = globalThis.localStorage) {
  try {
    if (!storage) return cloneDefaultPresets();
    const raw = storage.getItem(STORAGE_PRESETS_KEY);
    if (!raw) return cloneDefaultPresets();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return cloneDefaultPresets();
    const normalized = parsed.map((item, idx) => normalizePreset(item, idx)).filter(Boolean);
    return normalized.length ? normalized : cloneDefaultPresets();
  } catch {
    return cloneDefaultPresets();
  }
}

export function savePresets(presets, storage = globalThis.localStorage) {
  try {
    if (!storage) return;
    storage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors in Private Browsing
  }
}

export function addPreset(presets, { label, text, submit = true, category }) {
  const cleanText = typeof text === 'string' ? text : '';
  if (!cleanText) return presets;
  const resolvedCategory = category === 'slash' || (!category && cleanText.startsWith('/'))
    ? 'slash'
    : 'phrase';
  const cleanLabel = typeof label === 'string' && label.trim()
    ? label.trim()
    : cleanText.trim().slice(0, 18);
  const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return [
    ...presets,
    {
      id,
      label: cleanLabel,
      text: cleanText,
      submit: Boolean(submit),
      category: resolvedCategory
    }
  ];
}

export function removePreset(presets, id) {
  return presets.filter((item) => item.id !== id);
}

export function resetPresets(storage = globalThis.localStorage) {
  const defaults = cloneDefaultPresets();
  savePresets(defaults, storage);
  return defaults;
}
