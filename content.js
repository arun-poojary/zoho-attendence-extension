
(() => {
  const TARGET_HASH = '#attendance/entry/summary-mode:list';
  const PANEL_ID = 'zoho-attendance-helper';
  const API_URL = '/amtstaff/AttendanceViewAction.zp';

  let isLoading = false;
  let hasRequested = false;

  let workedSecondsAtFetch = 0;
  let lastFetchTime = null;
  let targetSeconds = 0;
  let counterInterval = null;
  let isAttendanceRunning = false;

  // --------------------------------
  // API
  // --------------------------------

  function getCsrfToken() {
    return document.cookie
      .split('; ')
      .find(cookie => cookie.startsWith('CSRF_TOKEN='))
      ?.split('=')[1] || '';
  }

  async function fetchAttendance() {
    const body = new URLSearchParams({
      mode: 'getAttList',
      conreqcsr: getCsrfToken(),
      loadToday: 'false',
      view: 'week',
      preMonth: '0',
      weekStarts: '1'
    });

    const response = await fetch(API_URL, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }

    return response.json();
  }

  // --------------------------------
  // Date and attendance calculation
  // --------------------------------

  function getTodayDate() {
    const date = new Date();

    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')
    ].join('-');
  }

  function parseAttendanceDate(value) {
    if (!value || value === '-') return null;

    const match = value.match(
      /(\d{1,2})-([A-Za-z]{3})-(\d{4})\s*-\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i
    );

    if (!match) return null;

    const [, day, month, year, hour, minute, period] = match;

    const months = {
      jan: 0, feb: 1, mar: 2, apr: 3,
      may: 4, jun: 5, jul: 6, aug: 7,
      sep: 8, oct: 9, nov: 10, dec: 11
    };

    let hours = Number(hour);
    const minutes = Number(minute);
    const monthIndex = months[month.toLowerCase()];

    if (monthIndex === undefined) return null;

    if (period.toUpperCase() === 'PM' && hours !== 12) {
      hours += 12;
    }

    if (period.toUpperCase() === 'AM' && hours === 12) {
      hours = 0;
    }

    return new Date(
      Number(year),
      monthIndex,
      Number(day),
      hours,
      minutes
    ).getTime();
  }

  function getTodayEntries(data) {
    const today = getTodayDate();

    if (Array.isArray(data[today])) {
      return data[today];
    }

    if (data.entries && Array.isArray(data.entries[today])) {
      return data.entries[today];
    }

    if (
      data.attendanceEntries &&
      Array.isArray(data.attendanceEntries[today])
    ) {
      return data.attendanceEntries[today];
    }

    return [];
  }

  function getLatestAttendanceRecord(records) {
    if (!records.length) return null;

    const ongoingRecords = records.filter(
      record => record.tdate === '-'
    );

    const recordsToCheck = ongoingRecords.length
      ? ongoingRecords
      : records;

    return recordsToCheck.reduce((latest, record) => {
      const currentTime = parseAttendanceDate(record.fdate);
      const latestTime = latest
        ? parseAttendanceDate(latest.fdate)
        : null;

      if (currentTime === null) return latest;

      if (latestTime === null || currentTime > latestTime) {
        return record;
      }

      return latest;
    }, null);
  }

  function getTodayWorkingTime(data) {
    const todayRecords = getTodayEntries(data);

    if (!todayRecords.length) {
      return {
        workedSeconds: 0,
        isRunning: false
      };
    }

    const lastRecord = getLatestAttendanceRecord(todayRecords);

    if (!lastRecord) {
      return {
        workedSeconds: 0,
        isRunning: false
      };
    }

    const totalSeconds =
      (Number(lastRecord.totalSecs) || 0) +
      (Number(lastRecord.lsecs) || 0);

    return {
      workedSeconds: Math.max(0, totalSeconds),
      isRunning: lastRecord.tdate === '-'
    };
  }

  function getTargetSeconds(data) {
    const fullDayMinutes = Number(data.fullday);

    if (!Number.isFinite(fullDayMinutes) || fullDayMinutes <= 0) {
      throw new Error('Full-day working hours not found');
    }

    return fullDayMinutes * 60;
  }

  // --------------------------------
  // Time formatting
  // --------------------------------

  // Display only hours and minutes.
  function secondsToTime(seconds) {
  const safeSeconds = Math.max(0, Math.floor(seconds));

  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;

  return [hours, minutes, remainingSeconds]
    .map(value => String(value).padStart(2, '0'))
    .join(':');
}

  function formatTime(date) {
    return date.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  }

  // --------------------------------
  // Panel
  // --------------------------------

  function createPanel() {
    const rightNav = document.querySelector('.zpl_rnav');

    if (!rightNav || !rightNav.parentNode) return null;

    let panel = document.getElementById(PANEL_ID);

    if (!panel) {
      panel = document.createElement('div');
      panel.id = PANEL_ID;
    }

    if (panel.nextElementSibling !== rightNav) {
      rightNav.parentNode.insertBefore(panel, rightNav);
    }

    return panel;
  }

  function renderResult(workedSeconds) {
    const panel = createPanel();

    if (!panel) return;

    const remainingSeconds = Math.max(
      0,
      targetSeconds - workedSeconds
    );

    if (remainingSeconds === 0) {
      stopAttendanceCounter();

      panel.innerHTML = `
        <div class="zoho-completed">
          ✓ Full Day Completed
        </div>
        <button id="zoho-refresh" title="Refresh attendance">↻</button>
      `;

      attachRefreshButton(panel);
      return;
    }

    let footerContent = '';

    if (isAttendanceRunning) {
      const expectedTime = new Date(
        Date.now() + remainingSeconds * 1000
      );

      footerContent = `
        <span>Full Day At</span>
        <strong>${formatTime(expectedTime)}</strong>
      `;
    } else {
      footerContent = `
        <span>Attendance Paused</span>
        <strong>Refresh after punch-in</strong>
      `;
    }

    panel.innerHTML = `
      <div class="zoho-info">
        <div class="zoho-heading">Attendance Remaining</div>
        <div class="zoho-remaining">
          ${secondsToTime(remainingSeconds)}
        </div>
      </div>

      <div class="zoho-footer">
        ${footerContent}
      </div>

      <button id="zoho-refresh" title="Refresh attendance">↻</button>
    `;

    attachRefreshButton(panel);
  }

  function attachRefreshButton(panel) {
    panel.querySelector('#zoho-refresh')
      ?.addEventListener('click', refreshAttendance);
  }

  function showError(message) {
    const panel = createPanel();

    if (!panel) return;

    panel.innerHTML = `
      <div class="zoho-error">${message}</div>
      <button id="zoho-refresh" title="Retry">↻</button>
    `;

    attachRefreshButton(panel);
  }

  // --------------------------------
  // Local counter
  // --------------------------------

  function getCurrentWorkedSeconds() {
    if (!lastFetchTime || !isAttendanceRunning) {
      return workedSecondsAtFetch;
    }

    const elapsedSeconds = Math.floor(
      (Date.now() - lastFetchTime) / 1000
    );

    return workedSecondsAtFetch + elapsedSeconds;
  }

  function startAttendanceCounter() {
    stopAttendanceCounter();

    if (!isAttendanceRunning) return;

    if (workedSecondsAtFetch >= targetSeconds) {
      renderResult(workedSecondsAtFetch);
      return;
    }

    counterInterval = setInterval(() => {
      if (window.location.hash !== TARGET_HASH) {
        stopAttendanceCounter();
        return;
      }

      const currentWorkedSeconds = getCurrentWorkedSeconds();

      if (currentWorkedSeconds >= targetSeconds) {
        workedSecondsAtFetch = targetSeconds;
        lastFetchTime = Date.now();

        renderResult(targetSeconds);
        stopAttendanceCounter();

        console.log('Full day completed. Counter stopped.');
        return;
      }

      renderResult(currentWorkedSeconds);
    }, 1000);
  }

  function stopAttendanceCounter() {
    if (counterInterval !== null) {
      clearInterval(counterInterval);
      counterInterval = null;
    }
  }

  // --------------------------------
  // Refresh attendance
  // --------------------------------

  async function refreshAttendance() {
    if (isLoading || window.location.hash !== TARGET_HASH) {
      return;
    }

    isLoading = true;
    stopAttendanceCounter();

    const panel = createPanel();

    if (panel) {
      panel.innerHTML = `
        <div class="zoho-status">Loading attendance...</div>
      `;
    }

    try {
      const data = await fetchAttendance();

      const attendance = getTodayWorkingTime(data);

      workedSecondsAtFetch = attendance.workedSeconds;
      isAttendanceRunning = attendance.isRunning;
      targetSeconds = getTargetSeconds(data);
      lastFetchTime = Date.now();

      console.log(
        'Worked time:',
        secondsToTime(workedSecondsAtFetch)
      );

      console.log(
        'Target time:',
        secondsToTime(targetSeconds)
      );

      console.log(
        'Attendance running:',
        isAttendanceRunning
      );

      console.log(
        'Remaining time:',
        secondsToTime(
          Math.max(0, targetSeconds - workedSecondsAtFetch)
        )
      );

      renderResult(workedSecondsAtFetch);

      startAttendanceCounter();
    } catch (error) {
      console.error('Attendance API error:', error);
      showError(error.message || 'Unable to fetch attendance');
    } finally {
      isLoading = false;
    }
  }

  // --------------------------------
  // Page navigation
  // --------------------------------

  function removePanel() {
    document.getElementById(PANEL_ID)?.remove();
  }

  function resetAttendance() {
    stopAttendanceCounter();

    workedSecondsAtFetch = 0;
    lastFetchTime = null;
    targetSeconds = 0;
    isAttendanceRunning = false;
  }

  function checkPage() {
    if (window.location.hash !== TARGET_HASH) {
      removePanel();
      resetAttendance();
      hasRequested = false;
      return;
    }

    const panel = createPanel();

    if (panel && lastFetchTime !== null) {
      renderResult(getCurrentWorkedSeconds());
    }

    if (!hasRequested) {
      hasRequested = true;
      refreshAttendance();
    }
  }

  function initialize() {
    checkPage();

    window.addEventListener('hashchange', checkPage);

    const observer = new MutationObserver(() => {
      if (window.location.hash !== TARGET_HASH) {
        removePanel();
        return;
      }

      const rightNav = document.querySelector('.zpl_rnav');

      if (!rightNav) return;

      const panel = document.getElementById(PANEL_ID);

      if (!panel || panel.nextElementSibling !== rightNav) {
        checkPage();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  if (document.body) {
    initialize();
  } else {
    document.addEventListener('DOMContentLoaded', initialize);
  }
})();
