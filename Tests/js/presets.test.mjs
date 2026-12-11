import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_PRESETS_KEY,
  DEFAULT_AI_PRESETS,
  loadPresets,
  savePresets,
  addPreset,
  removePreset,
  resetPresets
} from '../../Web/presets.js';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

test('presets load defaults, survive corrupt storage, and support add/remove/reset', () => {
  const storage = makeMemoryStorage();

  const initial = loadPresets(storage);
  assert.equal(initial.length, DEFAULT_AI_PRESETS.length);
  assert.equal(initial[0].text, '/');

  // Corrupt storage falls back safely to defaults
  storage.setItem(STORAGE_PRESETS_KEY, '{not-json');
  assert.equal(loadPresets(storage).length, DEFAULT_AI_PRESETS.length);

  // Add and persist custom preset
  const added = addPreset(initial, {
    label: '/review',
    text: '/review ',
    submit: false,
    category: 'slash'
  });
  assert.equal(added.length, initial.length + 1);
  savePresets(added, storage);
  const reloaded = loadPresets(storage);
  assert.equal(reloaded[reloaded.length - 1].label, '/review');
  assert.equal(reloaded[reloaded.length - 1].category, 'slash');

  // Remove preset
  const removed = removePreset(reloaded, reloaded[reloaded.length - 1].id);
  assert.equal(removed.length, initial.length);

  // Reset restores defaults
  const restored = resetPresets(storage);
  assert.equal(restored.length, DEFAULT_AI_PRESETS.length);
});
