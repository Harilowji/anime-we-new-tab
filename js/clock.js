import { getState, subscribe } from './state.js';

export function initClock() {
  const timeEl = document.getElementById('clock-time');
  const dateEl = document.getElementById('clock-date');

  if (!timeEl || !dateEl) {
    return () => {};
  }

  const weekdayFmt = new Intl.DateTimeFormat('en-US', { weekday: 'long' });
  const dayFmt = new Intl.DateTimeFormat('en-US', { day: '2-digit' });
  const monthFmt = new Intl.DateTimeFormat('en-US', { month: 'short' });

  let lastTimeStr = '';
  let lastDateKey = '';
  let timerId = null;
  let destroyed = false;

  function pad2(n) {
    return n < 10 ? `0${n}` : String(n);
  }

  function formatTime(now, { use24Hour, showSeconds }) {
    let hours = now.getHours();
    let suffix = '';
    if (!use24Hour) {
      suffix = hours >= 12 ? ' PM' : ' AM';
      hours = hours % 12 || 12;
    }
    const base = `${pad2(hours)}:${pad2(now.getMinutes())}`;
    return showSeconds ? `${base}:${pad2(now.getSeconds())}${suffix}` : `${base}${suffix}`;
  }

  function renderIfChanged(now) {
    const st = getState();
    const nextTime = formatTime(now, st);
    if (nextTime !== lastTimeStr) {
      lastTimeStr = nextTime;
      timeEl.textContent = nextTime;
      timeEl.setAttribute('datetime', `${pad2(now.getHours())}:${pad2(now.getMinutes())}`);
    }

    const dateKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
    if (dateKey !== lastDateKey) {
      lastDateKey = dateKey;
      const weekday = weekdayFmt.format(now).toUpperCase();
      const day = dayFmt.format(now);
      const month = monthFmt.format(now).toUpperCase();
      dateEl.textContent = `${weekday} • ${day} ${month}`;
    }
  }

  function clearTimer() {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  }

  function scheduleNextTick() {
    clearTimer();
    if (destroyed || document.hidden) {
      return;
    }

    const now = new Date();
    renderIfChanged(now);

    const { showSeconds } = getState();
    const delay = showSeconds
      ? 1000 - now.getMilliseconds() + 15
      : (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 25;

    timerId = window.setTimeout(scheduleNextTick, Math.max(50, delay));
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      clearTimer();
    } else {
      scheduleNextTick();
    }
  }

  const unsubscribe = subscribe((next, prev) => {
    if (next.use24Hour !== prev.use24Hour || next.showSeconds !== prev.showSeconds) {
      lastTimeStr = '';
      scheduleNextTick();
    }
  });

  document.addEventListener('visibilitychange', handleVisibilityChange);
  scheduleNextTick();

  return function destroyClock() {
    destroyed = true;
    clearTimer();
    unsubscribe();
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}
