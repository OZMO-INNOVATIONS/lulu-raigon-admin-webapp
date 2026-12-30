/* ==========================================================================
   Raigon Arts Management System - Custom Crextio Date Calendar Picker
   Unified Year + Month + Day Calendar across Dashboard, Modals & Compare View
   ========================================================================== */

const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

class RaigonMonthPicker {
  constructor() {
    this.activePopup = null;
    this.activeTarget = null;
    this.init();
  }

  init() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.enhanceAll());
    } else {
      this.enhanceAll();
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.rg-month-picker') && !e.target.closest('.rg-month-popover')) {
        this.close();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
    });

    const reposition = () => {
      if (this.activePopup && this.activeTarget) {
        this.positionPopover(this.activeTarget.trigger, this.activePopup);
      }
    };
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
  }

  enhanceAll(root = document) {
    (root || document).querySelectorAll('input[type="month"], input[type="date"], input[data-rg-calendar="true"]').forEach(input => {
      this.enhance(input);
    });
  }

  parseDateParts(value) {
    const clean = String(value || '').trim();
    if (!clean || clean === 'all') return null;
    const match = clean.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/);
    if (!match) return null;
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const day = match[3] ? parseInt(match[3], 10) : null;
    if (month < 1 || month > 12) return null;
    return { year, month, day };
  }

  formatDisplay(value, allowAll = false, totalCount = 0) {
    if (allowAll && (!value || value === 'all')) {
      return `All Months (${totalCount})`;
    }
    const parts = this.parseDateParts(value);
    if (!parts) return 'Select Date';
    const monShort = MONTH_NAMES_SHORT[parts.month - 1];
    if (parts.day) {
      return `${String(parts.day).padStart(2, '0')} ${monShort} ${parts.year}`;
    }
    return `${MONTH_NAMES_FULL[parts.month - 1]} ${parts.year}`;
  }

  enhance(input, options = {}) {
    if (!input) return;
    if (input.dataset.rgMonthInit === 'true') {
      if (options.allowAll !== undefined || options.compact !== undefined) {
        input._rgOptions = {
          allowAll: Boolean(options.allowAll ?? input._rgOptions?.allowAll),
          compact: Boolean(options.compact ?? input._rgOptions?.compact)
        };
      }
      this.syncTriggerLabel(input);
      return;
    }
    input.dataset.rgMonthInit = 'true';
    input.style.display = 'none';

    const allowAll = Boolean(options.allowAll || input.dataset.allowAll === 'true');
    const compact = Boolean(options.compact || input.dataset.compact === 'true');

    const wrap = document.createElement('div');
    wrap.className = `rg-month-picker ${compact ? 'is-compact' : ''}`;

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'rg-month-trigger';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.innerHTML = `
      <span class="rg-month-trigger-left">
        <span class="rg-month-cal-badge"><i class="fa-regular fa-calendar"></i></span>
        <span class="rg-month-label">${this.formatDisplay(input.value, allowAll, this.getSavedMonthKeys().size)}</span>
      </span>
      <i class="fa-solid fa-chevron-down rg-month-chevron"></i>
    `;

    wrap.appendChild(trigger);
    input.parentNode.insertBefore(wrap, input.nextSibling);

    input._rgTrigger = trigger;
    input._rgWrap = wrap;
    input._rgOptions = { allowAll, compact };

    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.activeTarget && this.activeTarget.input === input) {
        this.close();
      } else {
        this.open(input);
      }
    });
  }

  syncTriggerLabel(input) {
    if (!input || !input._rgTrigger) return;
    const opts = input._rgOptions || {};
    const labelEl = input._rgTrigger.querySelector('.rg-month-label');
    if (labelEl) {
      labelEl.textContent = this.formatDisplay(input.value, opts.allowAll, this.getSavedMonthKeys().size);
    }
  }

  getSavedMonthKeys() {
    if (!window.RaigonStorage) return new Set();
    try {
      if (typeof window.RaigonStorage.getAllMonths === 'function') {
        return new Set(window.RaigonStorage.getAllMonths().map(m => m.key));
      }
      if (typeof window.RaigonStorage.getLedgerMatrix === 'function') {
        return new Set((window.RaigonStorage.getLedgerMatrix().monthKeys || []));
      }
    } catch (_) {}
    return new Set();
  }

  getSavedBillDates() {
    if (!window.RaigonStorage) return new Set();
    const dates = new Set();
    try {
      if (typeof window.RaigonStorage.getLedgerMatrix === 'function') {
        const matrix = window.RaigonStorage.getLedgerMatrix();
        (matrix.months || []).forEach(m => {
          (m.dispatchDates || []).forEach(d => { if (d) dates.add(d); });
          if (m.salesDate) dates.add(m.salesDate);
          if (m.returnDate) dates.add(m.returnDate);
        });
      }
    } catch (_) {}
    return dates;
  }

  open(input) {
    this.close();
    if (!input._rgTrigger || !input._rgWrap) return;

    const opts = input._rgOptions || {};
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const parsed = this.parseDateParts(input.value);
    let viewYear;
    let viewMonth; // 1..12
    if (parsed) {
      viewYear = parsed.year;
      viewMonth = parsed.month;
    } else {
      const saved = Array.from(this.getSavedMonthKeys()).sort();
      const latest = saved[saved.length - 1];
      if (latest) {
        const [ly, lm] = latest.split('-');
        viewYear = parseInt(ly, 10) || now.getFullYear();
        viewMonth = parseInt(lm, 10) || (now.getMonth() + 1);
      } else {
        viewYear = now.getFullYear();
        viewMonth = now.getMonth() + 1;
      }
    }

    let mode = 'days'; // 'days' | 'months'
    const popover = document.createElement('div');
    popover.className = 'rg-month-popover';
    popover.setAttribute('role', 'dialog');

    const commitValue = (newVal) => {
      input.value = newVal;
      this.syncTriggerLabel(input);
      this.close();
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    const renderBody = () => {
      const savedMonths = this.getSavedMonthKeys();
      const savedDates = this.getSavedBillDates();
      const curParsed = this.parseDateParts(input.value);
      const selectedIso = curParsed && curParsed.day
        ? `${curParsed.year}-${String(curParsed.month).padStart(2, '0')}-${String(curParsed.day).padStart(2, '0')}`
        : '';
      const selectedMonthKey = curParsed
        ? `${curParsed.year}-${String(curParsed.month).padStart(2, '0')}`
        : '';

      if (mode === 'months') {
        const curMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        popover.innerHTML = `
          <div class="rg-mp-header">
            <button type="button" class="rg-mp-year-btn" data-year-nav="-1" title="Previous Year" aria-label="Previous year">
              <i class="fa-solid fa-chevron-left"></i>
            </button>
            <button type="button" class="rg-mp-title-toggle" data-toggle-mode="days" title="Back to Day Calendar">
              <span>${viewYear}</span>
              <i class="fa-solid fa-calendar-days" style="font-size: 11px; opacity: 0.75;"></i>
            </button>
            <button type="button" class="rg-mp-year-btn" data-year-nav="1" title="Next Year" aria-label="Next year">
              <i class="fa-solid fa-chevron-right"></i>
            </button>
          </div>
          <div class="rg-mp-grid">
            ${MONTH_NAMES_SHORT.map((name, idx) => {
              const monNum = idx + 1;
              const key = `${viewYear}-${String(monNum).padStart(2, '0')}`;
              const isSelected = selectedMonthKey === key;
              const hasData = savedMonths.has(key);
              const isCurrent = curMonthKey === key;
              return `
                <button type="button" class="rg-mp-tile ${isSelected ? 'is-selected' : ''} ${hasData ? 'has-data' : ''} ${isCurrent ? 'is-current' : ''}"
                  data-pick-month="${monNum}" title="${MONTH_NAMES_FULL[idx]} ${viewYear}">
                  <span>${name}</span>
                  ${hasData ? '<span class="rg-mp-dot"></span>' : ''}
                </button>
              `;
            }).join('')}
          </div>
          <div class="rg-mp-footer">
            ${opts.allowAll ? `
              <button type="button" class="rg-mp-foot-btn is-all ${input.value === 'all' ? 'active' : ''}" data-pick-date="all">
                <i class="fa-solid fa-layer-group"></i> All Months (${savedMonths.size})
              </button>
            ` : `
              <span class="rg-mp-legend"><span class="rg-mp-dot-inline"></span> Saved month</span>
            `}
            <button type="button" class="rg-mp-foot-btn" data-pick-date="${todayIso}">Today</button>
          </div>
        `;

        popover.querySelectorAll('[data-year-nav]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            viewYear += parseInt(btn.dataset.yearNav, 10);
            renderBody();
          });
        });

        popover.querySelectorAll('[data-toggle-mode]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            mode = 'days';
            renderBody();
          });
        });

        popover.querySelectorAll('[data-pick-month]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            viewMonth = parseInt(btn.dataset.pickMonth, 10);
            mode = 'days';
            renderBody();
          });
        });
      } else {
        // Full 7-column Day Calendar Grid with Year & Month steppers
        const firstDayOfWeek = new Date(viewYear, viewMonth - 1, 1).getDay(); // 0=Sun..6=Sat
        const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
        const prevMonthDays = new Date(viewYear, viewMonth - 1, 0).getDate();
        const viewMonthKey = `${viewYear}-${String(viewMonth).padStart(2, '0')}`;

        const cells = [];
        for (let i = firstDayOfWeek - 1; i >= 0; i--) {
          cells.push({ day: prevMonthDays - i, outside: true });
        }
        for (let d = 1; d <= daysInMonth; d++) {
          const iso = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          cells.push({ day: d, iso, outside: false });
        }
        const remainder = (7 - (cells.length % 7)) % 7;
        for (let d = 1; d <= remainder; d++) {
          cells.push({ day: d, outside: true });
        }

        popover.innerHTML = `
          <div class="rg-mp-header rg-mp-day-header">
            <div class="rg-mp-nav-cluster">
              <button type="button" class="rg-mp-year-btn" data-year-nav="-1" title="Previous Year" aria-label="Previous year">
                <i class="fa-solid fa-angles-left"></i>
              </button>
              <button type="button" class="rg-mp-year-btn" data-month-nav="-1" title="Previous Month" aria-label="Previous month">
                <i class="fa-solid fa-chevron-left"></i>
              </button>
            </div>
            <button type="button" class="rg-mp-title-toggle" data-toggle-mode="months" title="Click to choose Month &amp; Year">
              <span>${MONTH_NAMES_SHORT[viewMonth - 1]} ${viewYear}</span>
              <i class="fa-solid fa-caret-down" style="font-size: 10px; opacity: 0.8;"></i>
            </button>
            <div class="rg-mp-nav-cluster">
              <button type="button" class="rg-mp-year-btn" data-month-nav="1" title="Next Month" aria-label="Next month">
                <i class="fa-solid fa-chevron-right"></i>
              </button>
              <button type="button" class="rg-mp-year-btn" data-year-nav="1" title="Next Year" aria-label="Next year">
                <i class="fa-solid fa-angles-right"></i>
              </button>
            </div>
          </div>

          <div class="rg-mp-weekdays">
            ${WEEKDAY_LABELS.map(w => `<span>${w}</span>`).join('')}
          </div>

          <div class="rg-mp-days-grid">
            ${cells.map(c => {
              if (c.outside) {
                return `<span class="rg-mp-day is-outside">${c.day}</span>`;
              }
              const isSelected = selectedIso === c.iso || (!selectedIso && selectedMonthKey === viewMonthKey && c.day === 1);
              const isToday = todayIso === c.iso;
              const hasBillDate = savedDates.has(c.iso);
              return `
                <button type="button"
                  class="rg-mp-day ${isSelected ? 'is-selected' : ''} ${isToday ? 'is-today' : ''} ${hasBillDate ? 'has-data' : ''}"
                  data-pick-date="${c.iso}"
                  title="${String(c.day).padStart(2, '0')} ${MONTH_NAMES_FULL[viewMonth - 1]} ${viewYear}">
                  <span>${c.day}</span>
                  ${hasBillDate ? '<span class="rg-mp-dot"></span>' : ''}
                </button>
              `;
            }).join('')}
          </div>

          <div class="rg-mp-footer">
            ${opts.allowAll ? `
              <button type="button" class="rg-mp-foot-btn is-all ${input.value === 'all' ? 'active' : ''}" data-pick-date="all">
                <i class="fa-solid fa-layer-group"></i> All (${savedMonths.size})
              </button>
            ` : `
              <span class="rg-mp-legend">${savedMonths.has(viewMonthKey) ? '<span class="rg-mp-dot-inline"></span> Saved month' : `${MONTH_NAMES_SHORT[viewMonth - 1]} ${viewYear}`}</span>
            `}
            <div style="display: inline-flex; gap: 5px;">
              ${opts.allowAll ? `
                <button type="button" class="rg-mp-foot-btn ${selectedMonthKey === viewMonthKey ? 'active' : ''}"
                  data-pick-date="${viewMonthKey}-01" title="Filter to ${MONTH_NAMES_FULL[viewMonth - 1]} ${viewYear}">
                  Full ${MONTH_NAMES_SHORT[viewMonth - 1]}
                </button>
              ` : ''}
              <button type="button" class="rg-mp-foot-btn" data-pick-date="${todayIso}">Today</button>
            </div>
          </div>
        `;

        popover.querySelectorAll('[data-year-nav]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            viewYear += parseInt(btn.dataset.yearNav, 10);
            renderBody();
          });
        });

        popover.querySelectorAll('[data-month-nav]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            viewMonth += parseInt(btn.dataset.monthNav, 10);
            if (viewMonth < 1) { viewMonth = 12; viewYear--; }
            if (viewMonth > 12) { viewMonth = 1; viewYear++; }
            renderBody();
          });
        });

        popover.querySelectorAll('[data-toggle-mode]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            mode = 'months';
            renderBody();
          });
        });
      }

      popover.querySelectorAll('[data-pick-date]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          commitValue(btn.dataset.pickDate);
        });
      });
    };

    renderBody();
    document.body.appendChild(popover);
    input._rgWrap.classList.add('is-open');
    this.activePopup = popover;
    this.activeTarget = { input, trigger: input._rgTrigger, wrap: input._rgWrap };
    this.positionPopover(input._rgTrigger, popover);

    requestAnimationFrame(() => popover.classList.add('is-visible'));
  }

  positionPopover(trigger, popover) {
    const rect = trigger.getBoundingClientRect();
    const popWidth = 296;
    popover.style.width = `${popWidth}px`;

    const popHeight = popover.offsetHeight || 335;
    const spaceBelow = window.innerHeight - rect.bottom;
    const showAbove = spaceBelow < popHeight + 14 && rect.top > popHeight + 14;

    const top = showAbove
      ? Math.max(10, rect.top - popHeight - 8)
      : Math.min(window.innerHeight - popHeight - 10, rect.bottom + 8);
    let left = rect.left;
    if (left + popWidth > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popWidth - 12);
    }

    popover.style.top = `${top}px`;
    popover.style.left = `${left}px`;
  }

  close() {
    if (this.activePopup) {
      this.activePopup.remove();
      this.activePopup = null;
    }
    if (this.activeTarget && this.activeTarget.wrap) {
      this.activeTarget.wrap.classList.remove('is-open');
    }
    this.activeTarget = null;
  }
}

window.RaigonMonthPicker = new RaigonMonthPicker();
