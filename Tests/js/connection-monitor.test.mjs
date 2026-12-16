import test from 'node:test';
import assert from 'node:assert/strict';
import { monitorConnection } from '../../Web/connection-monitor.js';

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const events = [];
  const monitor = monitorConnection({
    sendPing: () => events.push('ping'),
    onTimeout: () => events.push('timeout'),
  });
  return { monitor, events, tick: ms => t.mock.timers.tick(ms) };
}

test('a stalled opening attempt expires once, even if it opens late', (t) => {
  const { monitor, events, tick } = setup(t);
  tick(7999);
  assert.deepEqual(events, []);
  tick(1);
  monitor.opened();
  tick(10000);
  assert.deepEqual(events, ['timeout']);
});

test('pongs renew the response deadline, outgoing pings do not', (t) => {
  const { monitor, events, tick } = setup(t);
  monitor.opened();
  monitor.opened();
  for (let i = 0; i < 5; i++) {
    tick(2000);
    monitor.pong();
  }
  assert.deepEqual(events, Array(5).fill('ping'));
  tick(5999);
  assert.ok(!events.includes('timeout'));
  tick(1);
  assert.equal(events.at(-1), 'timeout');
  const count = events.length;
  monitor.pong();
  tick(12000);
  assert.equal(events.length, count);
});

test('stopping on background or replacement cancels every timer', (t) => {
  const { monitor, events, tick } = setup(t);
  monitor.opened();
  tick(2000);
  monitor.stop();
  monitor.stop();
  monitor.pong();
  tick(10000);
  assert.deepEqual(events, ['ping']);
});
