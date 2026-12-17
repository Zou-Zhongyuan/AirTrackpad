// One monitor per socket. A silent peer can leave readyState OPEN indefinitely.
export function monitorConnection({ sendPing, onTimeout, clock = globalThis }) {
  let deadline = null;
  let heartbeat = null;
  let stopped = false;

  function stop() {
    stopped = true;
    clock.clearTimeout(deadline);
    clock.clearInterval(heartbeat);
  }

  function arm(timeout) {
    clock.clearTimeout(deadline);
    deadline = clock.setTimeout(() => {
      if (stopped) return;
      stop();
      onTimeout();
    }, timeout);
  }

  arm(8000);
  return {
    opened() {
      if (stopped || heartbeat !== null) return;
      arm(6000);
      heartbeat = clock.setInterval(() => {
        if (!stopped) sendPing();
      }, 2000);
    },
    pong() {
      if (!stopped && heartbeat !== null) arm(6000);
    },
    stop,
  };
}
