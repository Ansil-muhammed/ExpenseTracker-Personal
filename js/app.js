(function () {
  const { loadData, saveData, uid, loadTheme, saveTheme } = window.GapStorage;
  const { toMonthKey, toDateKey, addDays, getNthWeekdayDate, daysUntil, nextRechargeDate, getEmiStats, defaultRepayDate, computeSummary } = window.GapCalc;

  const CATEGORIES = [
    'Food',
    'Travel',
    'Groceries',
    'Shopping',
    'Health',
    'Entertainment',
    'Family',
    'Other'
  ];

  let data = loadData();
  let activeTab = 'home';
  let selectedEmiId = null;
  let deferredInstallPrompt = null;

  // Bootstrap instances
  let emiModal, emiDetailModal, billModal, loanModal, appToast;

  function fmtMoney(num) {
    const val = Number(num) || 0;
    const sign = val < 0 ? '-' : '';
    return sign + '₹' + Math.abs(Math.round(val)).toLocaleString('en-IN');
  }

  function ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    document.getElementById('appToastMsg').textContent = msg;
    appToast.show();
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-bs-theme', theme);
    const icon = document.getElementById('themeIcon');
    icon.className = theme === 'dark' ? 'bi bi-sun' : 'bi bi-moon-stars';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#0b1120' : '#4f46e5');
  }

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll('.tab-view').forEach((el) => {
      el.classList.toggle('active', el.id === `tab-${tab}`);
    });
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === tab);
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderAll() {
    const now = new Date();
    const s = computeSummary(data, now);

    // Header month label
    const monthLabel = s.activeDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    document.getElementById('currentMonthLabel').textContent =
      s.isUpcoming ? `${monthLabel} (Starting soon)` : monthLabel;

    renderHome(s, now);
    renderSpend(s);
    renderEmisAndBills(s, now);
    renderBorrowed(s);
    renderSettings();
  }

  function renderHome(s, now) {
    document.getElementById('homeAccountBalance').textContent = fmtMoney(s.accountBalance);
    document.getElementById('homeLeftAmount').textContent = fmtMoney(s.leftThisMonth);

    const salBtn = document.getElementById('salaryToggleBtn');
    const salStatus = document.getElementById('homeSalaryStatus');
    const leftLabel = document.getElementById('homeLeftLabel');
    if (s.salaryCreditedThisMonth) {
      salBtn.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i> Salary Credited';
      salStatus.textContent = `Salary credited: ${fmtMoney(s.salary)}`;
      leftLabel.textContent = 'Budget Left this month';
    } else {
      salBtn.innerHTML = '<i class="bi bi-plus-circle me-1"></i> Salary Received';
      salStatus.textContent = `Salary Pending: ${fmtMoney(s.salary)} (${ordinal(s.salDay)})`;
      leftLabel.textContent = 'Projected Budget Left (after salary)';
    }

    document.getElementById('homeBalanceBreakdown').textContent =
      `Opening: ${fmtMoney(s.openingBal)} · Others' held: ${fmtMoney(s.othersHeldInAccount)} · Spent: ${fmtMoney(s.spentMonth)}`;

    // Insight mini strip
    const txnCount = s.monthExps.length;
    const elapsedDays = s.isUpcoming ? 1 : Math.max(1, now.getDate());
    const dailyAvg = s.spentMonth / elapsedDays;
    const largest = s.monthExps.reduce((max, e) => Math.max(max, Number(e.amt) || 0), 0);
    document.getElementById('insightDailyAvg').textContent = fmtMoney(dailyAvg);
    document.getElementById('insightTxnCount').textContent = String(txnCount);
    document.getElementById('insightLargest').textContent = fmtMoney(largest);

    // Spending Trend SVG Line Chart
    renderSpendingTrend(s);

    // Monthly Summary Grid (Others' EMIs + Personal EMIs + Bills = Grand Total)
    const othersCount = data.emis.filter((e) => {
      if (!e.forOther) return false;
      const st = getEmiStats(e, s.activeDate);
      return !st.isClosed || s.isUpcoming;
    }).length;
    const personalCount = data.emis.filter((e) => {
      if (e.forOther) return false;
      const st = getEmiStats(e, s.activeDate);
      return !st.isClosed || s.isUpcoming;
    }).length;
    const billsCount = data.bills.length;
    const grandTotal = s.othersEmiMonthlyTotal + s.emiTotal + s.billsTotal;

    document.getElementById('sumOthersCount').textContent = String(othersCount);
    document.getElementById('sumOthersTotal').textContent = fmtMoney(s.othersEmiMonthlyTotal);
    document.getElementById('sumPersonalCount').textContent = String(personalCount);
    document.getElementById('sumPersonalTotal').textContent = fmtMoney(s.emiTotal);
    document.getElementById('sumBillsCount').textContent = String(billsCount);
    document.getElementById('sumBillsTotal').textContent = fmtMoney(s.billsTotal);
    document.getElementById('sumGrandTotal').textContent = fmtMoney(grandTotal);

    document.getElementById('tileEmi').textContent = fmtMoney(s.emiTotal);
    document.getElementById('tileBills').textContent = fmtMoney(s.billsTotal);
    document.getElementById('tileSpent').textContent = fmtMoney(s.spentMonth);
    document.getElementById('tileSave').textContent = fmtMoney(s.saveTarget);

    // Today progress
    document.getElementById('todaySpent').textContent = fmtMoney(s.spentToday);
    document.getElementById('todayLimit').textContent = fmtMoney(s.dailyLimit);
    document.getElementById('todayDaysLeft').textContent =
      `${s.daysRemaining} day${s.daysRemaining === 1 ? '' : 's'} remaining (incl. today)`;

    const bar = document.getElementById('todayProgressBar');
    const badge = document.getElementById('todayStatusBadge');
    let pct = 0;
    let isOver = false;
    if (s.dailyLimit > 0) {
      pct = (s.spentToday / s.dailyLimit) * 100;
      isOver = s.spentToday > s.dailyLimit;
    } else if (s.spentToday > 0) {
      pct = 100;
      isOver = true;
    }

    bar.style.width = `${Math.min(100, Math.round(pct))}%`;
    bar.className = `progress-bar ${isOver ? 'bg-danger' : 'bg-success'}`;
    if (isOver) {
      badge.textContent = 'Over limit';
      badge.className = 'small fw-semibold text-danger';
    } else {
      badge.textContent = 'On track';
      badge.className = 'small fw-semibold text-success';
    }

    // Gap card
    document.getElementById('gapAmount').textContent = fmtMoney(s.gap);
    document.getElementById('gapDueTotal').textContent = fmtMoney(s.earlyDueTotal);
    document.getElementById('gapAside').textContent = fmtMoney(s.aside);

    const strip = document.getElementById('dayStrip');
    let stripHtml = '';
    for (let d = 1; d <= 14; d++) {
      const classes = ['day-cell'];
      if (s.dueDaysNextMonth.has(d)) classes.push('has-due');
      if (d === s.salDay) classes.push('is-salary');
      stripHtml += `<div class="${classes.join(' ')}" title="Day ${d}">${d}</div>`;
    }
    strip.innerHTML = stripHtml;

    // Others' EMIs pending receive or pay for active month
    const collectEl = document.getElementById('homeCollectList');
    const pendingCollect = data.emis.filter((emi) => {
      if (!emi.forOther) return false;
      const st = getEmiStats(emi, s.activeDate);
      if (st.isClosed && !s.isUpcoming) return false;
      const mStatus = (emi.status && emi.status[s.curMonth]) || {};
      return !mStatus.received || !mStatus.paid;
    });

    if (pendingCollect.length === 0) {
      collectEl.innerHTML = '<div class="empty-state">All others\' EMIs are received and paid.</div>';
    } else {
      collectEl.innerHTML = pendingCollect.map((emi) => {
        const mStatus = (emi.status && emi.status[s.curMonth]) || {};
        const received = Boolean(mStatus.received);
        const paid = Boolean(mStatus.paid);
        return `
          <div class="item-row flex-column align-items-stretch">
            <div class="d-flex justify-content-between align-items-center">
              <div>
                <div class="item-title">
                  ${escapeHtml(emi.personName || 'Other')}
                  ${!received ? '<span class="badge text-bg-warning ms-1">Pending</span>' : '<span class="badge text-bg-success ms-1">Received</span>'}
                </div>
                <div class="item-sub">${escapeHtml(emi.name)} · Due ${ordinal(Number(emi.day) || 1)}</div>
              </div>
              <div class="fw-bold">${fmtMoney(emi.emi)}</div>
            </div>
            <div class="d-flex gap-2 mt-2">
              <button type="button" class="btn btn-sm ${received ? 'btn-success' : 'btn-outline-warning'} flex-grow-1" data-emi-received="${escapeHtml(emi.id)}">
                <i class="bi ${received ? 'bi-check-circle-fill' : 'bi-clock'} me-1"></i>
                ${received ? 'Received' : 'Mark Received'}
              </button>
              <button type="button" class="btn btn-sm ${paid ? 'btn-primary' : 'btn-outline-secondary'} flex-grow-1" data-emi-paid="${escapeHtml(emi.id)}">
                <i class="bi ${paid ? 'bi-check2-all' : 'bi-bank'} me-1"></i>
                ${paid ? 'Paid' : 'Mark Paid'}
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

    // To repay (open borrowings sorted by due date)
    const todayStr = toDateKey(now);
    const openLoans = data.loans
      .filter((l) => !l.repaid)
      .sort((a, b) => String(a.due || '').localeCompare(String(b.due || '')));

    const toRepayEl = document.getElementById('homeToRepayList');
    if (openLoans.length === 0) {
      toRepayEl.innerHTML = '<div class="empty-state">No open borrowings.</div>';
    } else {
      toRepayEl.innerHTML = openLoans.slice(0, 5).map((l) => {
        const overdue = l.due && l.due < todayStr;
        return `
          <div class="item-row">
            <div>
              <div class="item-title">
                ${escapeHtml(l.who)}
                ${overdue ? '<span class="badge overdue-badge ms-1">Overdue</span>' : ''}
              </div>
              <div class="item-sub">Due ${escapeHtml(l.due || '-')}${l.forBills ? ' · For bills/EMI' : ''}</div>
            </div>
            <div class="fw-bold ${overdue ? 'text-danger' : ''}">${fmtMoney(l.amt)}</div>
          </div>
        `;
      }).join('');
    }
  }

  function renderSpendingTrend(s) {
    const wrap = document.getElementById('spendingTrendChart');
    const rangeLabel = document.getElementById('trendRangeLabel');
    if (!wrap) return;

    const days = Math.max(7, Math.min(s.daysInMonth, 14));
    const bucket = new Array(days).fill(0);
    s.monthExps.forEach((e) => {
      const d = Number(String(e.date || '').split('-')[2]) || 1;
      const idx = Math.min(days - 1, Math.max(0, Math.floor(((d - 1) / s.daysInMonth) * days)));
      bucket[idx] += Number(e.amt) || 0;
    });

    const maxVal = Math.max(...bucket, 0);
    if (rangeLabel) rangeLabel.textContent = maxVal > 0 ? `Peak ${fmtMoney(maxVal)}` : 'No spends yet';

    const w = 320;
    const h = 92;
    const padX = 6;
    const padY = 12;
    const safeMax = maxVal > 0 ? maxVal : 1;

    const points = bucket.map((val, i) => {
      const x = padX + (i / (days - 1)) * (w - padX * 2);
      const y = maxVal > 0 ? (h - padY) - (val / safeMax) * (h - padY * 2) : (h - padY - 4);
      return { x, y };
    });

    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${h} L ${points[0].x.toFixed(1)} ${h} Z`;

    wrap.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="Spending trend chart">
        <defs>
          <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#5b63f1" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="#5b63f1" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        <path d="${areaPath}" fill="url(#trendGrad)" />
        <path d="${linePath}" fill="none" stroke="#5b63f1" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="${points[points.length - 1].x.toFixed(1)}" cy="${points[points.length - 1].y.toFixed(1)}" r="3.5" fill="#5b63f1" />
      </svg>
      <div class="d-flex justify-content-between small text-muted" style="margin-top:-6px;font-size:0.7rem;">
        <span>Day 1</span>
        <span>Mid</span>
        <span>Day ${s.daysInMonth}</span>
      </div>
    `;
  }

  function renderSpend(s) {
    document.getElementById('spendMonthTotal').textContent = fmtMoney(s.spentMonth);

    // Category totals
    const totals = {};
    CATEGORIES.forEach((c) => (totals[c] = 0));
    s.monthExps.forEach((e) => {
      const cat = totals[e.cat] !== undefined ? e.cat : 'Other';
      totals[cat] += Number(e.amt) || 0;
    });

    const catEntries = Object.entries(totals).filter(([, val]) => val > 0).sort((a, b) => b[1] - a[1]);
    const catEl = document.getElementById('categoryBreakdown');
    if (catEntries.length === 0) {
      catEl.innerHTML = '<div class="empty-state">No expenses recorded this month.</div>';
    } else {
      const maxVal = catEntries[0][1] || 1;
      catEl.innerHTML = catEntries.map(([cat, val]) => {
        const pct = Math.round((val / maxVal) * 100);
        return `
          <div class="mb-2">
            <div class="d-flex justify-content-between small">
              <span class="fw-semibold">${escapeHtml(cat)}</span>
              <span>${fmtMoney(val)}</span>
            </div>
            <div class="cat-bar-track">
              <div class="cat-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      }).join('');
    }

    // Current month list
    const listEl = document.getElementById('expenseList');
    const sorted = [...s.monthExps].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (sorted.length === 0) {
      listEl.innerHTML = '<div class="empty-state">Add your first expense above.</div>';
    } else {
      listEl.innerHTML = sorted.map((e) => `
        <div class="item-row">
          <div class="flex-grow-1">
            <div class="item-title">${escapeHtml(e.cat)} <span class="badge text-bg-light border ms-1">${escapeHtml(e.mode)}</span></div>
            <div class="item-sub">${escapeHtml(e.date)}${e.note ? ' · ' + escapeHtml(e.note) : ''}</div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <span class="fw-bold">${fmtMoney(e.amt)}</span>
            <button type="button" class="btn btn-sm btn-outline-danger py-0 px-2" data-del-exp="${escapeHtml(e.id)}" aria-label="Delete expense">
              <i class="bi bi-trash"></i>
            </button>
          </div>
        </div>
      `).join('');
    }
  }

  function renderEmisAndBills(s, now) {
    document.getElementById('emiMonthlyTotal').textContent = fmtMoney(s.emiTotal);
    document.getElementById('emiCombinedTotal').textContent = fmtMoney(s.combinedEmiTotal);
    const emiList = document.getElementById('emiList');
    if (data.emis.length === 0) {
      emiList.innerHTML = '<div class="empty-state">No EMIs added yet.</div>';
    } else {
      emiList.innerHTML = data.emis.map((emi) => {
        const st = getEmiStats(emi, s.activeDate);
        const mStatus = (emi.status && emi.status[s.curMonth]) || {};
        const received = Boolean(mStatus.received);
        const paid = Boolean(mStatus.paid);
        return `
          <div class="item-row flex-column align-items-stretch">
            <button type="button" class="emi-card-btn w-100" data-view-emi="${escapeHtml(emi.id)}">
              <div class="d-flex justify-content-between align-items-center">
                <div class="item-title">
                  ${escapeHtml(emi.name)}
                  ${emi.forOther ? `<span class="badge text-bg-info ms-1">${escapeHtml(emi.personName || 'Other')}</span>` : ''}
                  ${st.isClosed ? '<span class="badge text-bg-secondary ms-1">Closed</span>' : ''}
                </div>
                <div class="fw-bold">${fmtMoney(emi.emi)}<span class="small fw-normal text-secondary">/mo</span></div>
              </div>
              <div class="item-sub mt-1">
                Due ${ordinal(Number(emi.day) || 1)} · ${st.paidMonths}/${st.totalMonths} paid · Left: ${fmtMoney(st.amountLeft)}
                ${emi.forOther ? ' · Not deducted from salary' : ''}
              </div>
            </button>
            ${emi.forOther ? `
              <div class="d-flex gap-2 mt-2">
                <button type="button" class="btn btn-sm ${received ? 'btn-success' : 'btn-outline-warning'} flex-grow-1" data-emi-received="${escapeHtml(emi.id)}">
                  <i class="bi ${received ? 'bi-check-circle-fill' : 'bi-clock'} me-1"></i>
                  ${received ? 'Received' : 'Mark Received'}
                </button>
                <button type="button" class="btn btn-sm ${paid ? 'btn-primary' : 'btn-outline-secondary'} flex-grow-1" data-emi-paid="${escapeHtml(emi.id)}">
                  <i class="bi ${paid ? 'bi-check2-all' : 'bi-bank'} me-1"></i>
                  ${paid ? 'Paid' : 'Mark Paid'}
                </button>
              </div>
            ` : ''}
          </div>
        `;
      }).join('');
    }

    document.getElementById('billsMonthlyTotal').textContent = fmtMoney(s.billsTotal);
    const billList = document.getElementById('billList');
    if (data.bills.length === 0) {
      billList.innerHTML = '<div class="empty-state">No recurring bills added yet.</div>';
    } else {
      const sortedBills = [...data.bills].sort((a, b) => (Number(a.day) || 1) - (Number(b.day) || 1));
      const realToday = new Date();
      billList.innerHTML = sortedBills.map((b) => {
        const isRecharge = b.cat === 'Mobile Recharge' && b.lastDate;
        const isPendingWeekday = b.cat === 'Pending Due' && b.weekOfMonth && b.weekday !== undefined;
        const isBillPaid = Boolean(b.status && b.status[s.curMonth]);
        const nextDue = isRecharge ? nextRechargeDate(b) : '';
        const catBadge = b.cat && b.cat !== 'Bill' ? `<span class="badge text-bg-light border ms-1">${escapeHtml(b.cat)}</span>` : '';
        const paidBadge = isBillPaid ? '<span class="badge text-bg-success ms-1">Paid</span>' : '';
        let subText = `Due on ${ordinal(Number(b.day) || 1)} every month`;
        if (isRecharge) {
          subText = `Last: ${escapeHtml(b.lastDate)} · ${Number(b.validity) || 28}d · Next: <strong>${escapeHtml(nextDue)}</strong>`;
        } else if (isPendingWeekday) {
          const targetYear = isBillPaid
            ? (s.activeDate.getMonth() === 11 ? s.activeDate.getFullYear() + 1 : s.activeDate.getFullYear())
            : s.activeDate.getFullYear();
          const targetMonth = isBillPaid
            ? (s.activeDate.getMonth() === 11 ? 1 : s.activeDate.getMonth() + 2)
            : s.activeDate.getMonth() + 1;
          const calcDate = getNthWeekdayDate(targetYear, targetMonth, b.weekOfMonth, b.weekday);
          const rem = daysUntil(calcDate, realToday);
          const remText = rem === null ? '' : (rem > 0 ? `${rem} days left` : (rem === 0 ? 'Today' : `${Math.abs(rem)} days ago`));
          subText = `${isBillPaid ? 'Next' : 'Due'}: <strong>${escapeHtml(calcDate)}</strong>${remText ? ` · <span class="text-primary fw-semibold">${remText}</span>` : ''}`;
        }
        return `
        <div class="item-row flex-column align-items-stretch">
          <div class="d-flex justify-content-between align-items-center">
            <div>
              <div class="item-title">${escapeHtml(b.name)}${catBadge}${paidBadge}</div>
              <div class="item-sub">${subText}</div>
            </div>
            <span class="fw-bold">${fmtMoney(b.amt)}</span>
          </div>
          <div class="d-flex gap-2 mt-2">
            <button type="button" class="btn btn-sm ${isBillPaid ? 'btn-success' : 'btn-outline-primary'} flex-grow-1" data-bill-paid="${escapeHtml(b.id)}">
              <i class="bi ${isBillPaid ? 'bi-check-circle-fill' : 'bi-check2-circle'} me-1"></i>
              ${isBillPaid ? 'Paid (Undo)' : 'Mark Paid'}
            </button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-edit-bill="${escapeHtml(b.id)}" aria-label="Edit bill">
              <i class="bi bi-pencil"></i>
            </button>
            <button type="button" class="btn btn-sm btn-outline-danger" data-del-bill="${escapeHtml(b.id)}" aria-label="Delete bill">
              <i class="bi bi-trash"></i>
            </button>
          </div>
        </div>
      `;
      }).join('');
    }
  }

  function renderBorrowed(s) {
    const todayStr = s.todayStr;
    const open = data.loans
      .filter((l) => !l.repaid)
      .sort((a, b) => String(a.due || '').localeCompare(String(b.due || '')));
    const repaid = data.loans
      .filter((l) => l.repaid)
      .sort((a, b) => String(b.due || '').localeCompare(String(a.due || '')));

    const openTotal = open.reduce((sum, l) => sum + (Number(l.amt) || 0), 0);
    document.getElementById('borrowedOpenTotal').textContent = fmtMoney(openTotal);

    const openEl = document.getElementById('openLoanList');
    if (open.length === 0) {
      openEl.innerHTML = '<div class="empty-state">Nothing to repay right now.</div>';
    } else {
      openEl.innerHTML = open.map((l) => {
        const overdue = l.due && l.due < todayStr;
        return `
          <div class="item-row flex-column align-items-stretch">
            <div class="d-flex justify-content-between align-items-start">
              <div>
                <div class="item-title">
                  ${escapeHtml(l.who)}
                  ${overdue ? '<span class="badge overdue-badge ms-1">Overdue</span>' : ''}
                  ${l.forBills ? '<span class="badge text-bg-info ms-1">Bills/EMI</span>' : ''}
                </div>
                <div class="item-sub">
                  Due ${escapeHtml(l.due || '-')}${l.reason ? ' · ' + escapeHtml(l.reason) : ''}
                </div>
                ${l.note ? `<div class="item-sub fst-italic">${escapeHtml(l.note)}</div>` : ''}
              </div>
              <div class="fw-bold ${overdue ? 'text-danger' : ''}">${fmtMoney(l.amt)}</div>
            </div>
            <div class="d-flex gap-2 mt-2">
              <button type="button" class="btn btn-sm btn-success flex-grow-1" data-repay-loan="${escapeHtml(l.id)}">
                <i class="bi bi-check2"></i> Mark Repaid
              </button>
              <button type="button" class="btn btn-sm btn-outline-secondary" data-edit-loan="${escapeHtml(l.id)}" aria-label="Edit borrowing">
                <i class="bi bi-pencil"></i>
              </button>
              <button type="button" class="btn btn-sm btn-outline-danger" data-del-loan="${escapeHtml(l.id)}" aria-label="Delete borrowing">
                <i class="bi bi-trash"></i>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

    const repaidEl = document.getElementById('repaidLoanList');
    if (repaid.length === 0) {
      repaidEl.innerHTML = '<div class="empty-state">No repaid items yet.</div>';
    } else {
      repaidEl.innerHTML = repaid.map((l) => `
        <div class="item-row">
          <div>
            <div class="item-title text-decoration-line-through text-secondary">${escapeHtml(l.who)}</div>
            <div class="item-sub">Due ${escapeHtml(l.due || '-')}${l.reason ? ' · ' + escapeHtml(l.reason) : ''}</div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <span class="fw-semibold text-secondary">${fmtMoney(l.amt)}</span>
            <button type="button" class="btn btn-sm btn-outline-primary py-0 px-2" data-undo-loan="${escapeHtml(l.id)}">Undo</button>
            <button type="button" class="btn btn-sm btn-outline-danger py-0 px-2" data-del-loan="${escapeHtml(l.id)}" aria-label="Delete borrowing">
              <i class="bi bi-trash"></i>
            </button>
          </div>
        </div>
      `).join('');
    }
  }

  function renderSettings() {
    document.getElementById('setOpeningBal').value = data.openingBal || 0;
    document.getElementById('setSalary').value = data.salary;
    document.getElementById('setSalDay').value = data.salDay;
    document.getElementById('setSave').value = data.save;
    document.getElementById('setAside').value = data.aside;
    document.getElementById('setStartMonth').value = data.startMonth || toMonthKey(new Date());
  }

  function openEmiModal(emi = null) {
    document.getElementById('emiModalTitle').textContent = emi ? 'Edit EMI' : 'Add EMI';
    document.getElementById('emiId').value = emi ? emi.id : '';
    document.getElementById('emiName').value = emi ? emi.name : '';
    document.getElementById('emiLoan').value = emi ? emi.loan : '';
    document.getElementById('emiAmt').value = emi ? emi.emi : '';
    document.getElementById('emiDay').value = emi ? emi.day : 1;
    const curMonth = toMonthKey(new Date());
    document.getElementById('emiFirst').value = emi ? emi.first : curMonth;
    document.getElementById('emiLast').value = emi ? emi.last : curMonth;
    const forOther = Boolean(emi && emi.forOther);
    document.getElementById('emiForOther').checked = forOther;
    document.getElementById('emiPersonName').value = emi ? (emi.personName || '') : '';
    document.getElementById('emiPersonGroup').classList.toggle('d-none', !forOther);
    emiModal.show();
  }

  function openEmiDetail(id) {
    const emi = data.emis.find((x) => x.id === id);
    if (!emi) return;
    selectedEmiId = id;
    const st = getEmiStats(emi, new Date());
    document.getElementById('emiDetailTitle').textContent = emi.name + (st.isClosed ? ' (Closed)' : '');
    const pctPaid = st.totalMonths > 0 ? Math.round((st.paidMonths / st.totalMonths) * 100) : 0;
    document.getElementById('emiDetailBody').innerHTML = `
      <div class="mb-3">
        <div class="d-flex justify-content-between small mb-1">
          <span class="fw-semibold">Progress (${st.paidMonths}/${st.totalMonths} months)</span>
          <span class="fw-bold text-danger">Balance: ${fmtMoney(st.amountLeft)}</span>
        </div>
        <div class="progress" style="height: 8px;">
          <div class="progress-bar bg-success" role="progressbar" style="width: ${pctPaid}%" aria-valuenow="${pctPaid}" aria-valuemin="0" aria-valuemax="100"></div>
        </div>
      </div>
      <div class="detail-grid">
        <div class="detail-box"><div class="label">Loan Amount</div><div class="value">${fmtMoney(emi.loan)}</div></div>
        <div class="detail-box"><div class="label">Monthly EMI</div><div class="value">${fmtMoney(emi.emi)}</div></div>
        <div class="detail-box"><div class="label">First EMI</div><div class="value">${escapeHtml(emi.first)}</div></div>
        <div class="detail-box"><div class="label">Last EMI</div><div class="value">${escapeHtml(emi.last)}</div></div>
        <div class="detail-box"><div class="label">Total Months</div><div class="value">${st.totalMonths}</div></div>
        <div class="detail-box"><div class="label">Due Day</div><div class="value">${ordinal(Number(emi.day) || 1)}</div></div>
        <div class="detail-box"><div class="label">Months Paid</div><div class="value">${st.paidMonths}</div></div>
        <div class="detail-box"><div class="label">Remaining</div><div class="value">${st.remainingMonths}</div></div>
        <div class="detail-box"><div class="label">Amount Paid</div><div class="value text-success">${fmtMoney(st.amountPaid)}</div></div>
        <div class="detail-box"><div class="label">Balance to Pay</div><div class="value text-danger">${fmtMoney(st.amountLeft)}</div></div>
        <div class="detail-box"><div class="label">Total Payable</div><div class="value">${fmtMoney(st.totalPayable)}</div></div>
        <div class="detail-box"><div class="label">Total Interest</div><div class="value">${fmtMoney(st.totalInterest)}</div></div>
      </div>
    `;
    emiDetailModal.show();
  }

  function updateBillCategoryUI() {
    const cat = document.getElementById('billCat').value;
    const isRecharge = cat === 'Mobile Recharge';
    const isPendingWeekday = cat === 'Pending Due';
    document.getElementById('billDayGroup').classList.toggle('d-none', isRecharge || isPendingWeekday);
    document.getElementById('billRechargeGroup').classList.toggle('d-none', !isRecharge);
    document.getElementById('billWeekdayGroup').classList.toggle('d-none', !isPendingWeekday);
    document.getElementById('billDay').required = !isRecharge && !isPendingWeekday;
    document.getElementById('billLastDate').required = isRecharge;
    document.getElementById('billValidity').required = isRecharge;
    updateRechargePreview();
    updateWeekdayPreview();
  }

  function updateWeekdayPreview() {
    const preview = document.getElementById('billWeekdayPreview');
    const s = computeSummary(data, new Date());
    const weekNum = Number(document.getElementById('billWeekOfMonth').value) || 1;
    const weekday = Number(document.getElementById('billWeekday').value);
    const calcDate = getNthWeekdayDate(s.activeDate.getFullYear(), s.activeDate.getMonth() + 1, weekNum, weekday);
    const rem = daysUntil(calcDate, new Date());
    const remText = rem === null ? '' : (rem > 0 ? `${rem} days remaining` : (rem === 0 ? 'Today' : `${Math.abs(rem)} days ago`));
    preview.textContent = `Date: ${calcDate}${remText ? ` (${remText})` : ''}`;
  }

  function updateRechargePreview() {
    const preview = document.getElementById('billNextDatePreview');
    const lastDate = document.getElementById('billLastDate').value;
    const validity = Number(document.getElementById('billValidity').value) || 28;
    if (!lastDate) {
      preview.textContent = '';
      return;
    }
    preview.textContent = `Next recharge date: ${addDays(lastDate, validity)}`;
  }

  function openBillModal(bill = null) {
    document.getElementById('billModalTitle').textContent = bill ? 'Edit Bill' : 'Add Bill';
    document.getElementById('billId').value = bill ? bill.id : '';
    document.getElementById('billCat').value = bill && bill.cat ? bill.cat : 'Bill';
    document.getElementById('billName').value = bill ? bill.name : '';
    document.getElementById('billAmt').value = bill ? bill.amt : '';
    document.getElementById('billDay').value = bill ? bill.day : 1;
    document.getElementById('billLastDate').value = bill && bill.lastDate ? bill.lastDate : toDateKey(new Date());
    document.getElementById('billValidity').value = bill && bill.validity ? bill.validity : 28;
    document.getElementById('billWeekOfMonth').value = bill && bill.weekOfMonth ? bill.weekOfMonth : 1;
    document.getElementById('billWeekday').value = bill && bill.weekday !== undefined ? bill.weekday : 5;
    updateBillCategoryUI();
    billModal.show();
  }

  function openLoanModal(loan = null) {
    document.getElementById('loanModalTitle').textContent = loan ? 'Edit Borrowing' : 'Add Borrowing';
    document.getElementById('loanId').value = loan ? loan.id : '';
    document.getElementById('loanWho').value = loan ? loan.who : '';
    document.getElementById('loanAmt').value = loan ? loan.amt : '';
    document.getElementById('loanReason').value = loan ? (loan.reason || '') : '';
    document.getElementById('loanDue').value = loan ? loan.due : defaultRepayDate(data.salDay);
    document.getElementById('loanNote').value = loan ? (loan.note || '') : '';
    document.getElementById('loanForBills').checked = Boolean(loan && loan.forBills);
    loanModal.show();
  }

  function bindEvents() {
    // Navigation
    document.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', () => switchTab(el.dataset.nav));
    });

    // Theme toggle
    document.getElementById('themeToggleBtn').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-bs-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      saveTheme(next);
    });

    // Default expense date to today
    document.getElementById('expDate').value = toDateKey(new Date());

    // Expense submit
    document.getElementById('expenseForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const amt = Number(document.getElementById('expAmount').value);
      if (!amt || amt <= 0) return;
      const mode = document.querySelector('input[name="expMode"]:checked').value;
      data.exps.push({
        id: uid(),
        amt,
        cat: document.getElementById('expCategory').value,
        mode,
        date: document.getElementById('expDate').value,
        note: document.getElementById('expNote').value.trim()
      });
      saveData(data);
      document.getElementById('expAmount').value = '';
      document.getElementById('expNote').value = '';
      renderAll();
      showToast('Expense added');
    });

    // Add buttons
    document.getElementById('addEmiBtn').addEventListener('click', () => openEmiModal());
    document.getElementById('addBillBtn').addEventListener('click', () => openBillModal());
    document.getElementById('addLoanBtn').addEventListener('click', () => openLoanModal());

    // Toggle Person Name field in EMI modal
    document.getElementById('emiForOther').addEventListener('change', (e) => {
      document.getElementById('emiPersonGroup').classList.toggle('d-none', !e.target.checked);
    });

    // EMI form submit
    document.getElementById('emiForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('emiId').value;
      const first = document.getElementById('emiFirst').value;
      const last = document.getElementById('emiLast').value;
      if (last < first) {
        alert('Last EMI month cannot be before First EMI month.');
        return;
      }
      const existing = id ? data.emis.find((x) => x.id === id) : null;
      const forOther = document.getElementById('emiForOther').checked;
      const entry = {
        id: id || uid(),
        name: document.getElementById('emiName').value.trim(),
        loan: Number(document.getElementById('emiLoan').value),
        emi: Number(document.getElementById('emiAmt').value),
        day: Math.min(28, Math.max(1, Number(document.getElementById('emiDay').value))),
        first,
        last,
        forOther,
        personName: forOther ? document.getElementById('emiPersonName').value.trim() : '',
        status: existing && existing.status ? existing.status : {}
      };
      if (id) {
        const idx = data.emis.findIndex((x) => x.id === id);
        if (idx >= 0) data.emis[idx] = entry;
      } else {
        data.emis.push(entry);
      }
      saveData(data);
      emiModal.hide();
      renderAll();
      showToast(id ? 'EMI updated' : 'EMI added');
    });

    // EMI Detail actions
    document.getElementById('emiDetailEditBtn').addEventListener('click', () => {
      const emi = data.emis.find((x) => x.id === selectedEmiId);
      emiDetailModal.hide();
      if (emi) openEmiModal(emi);
    });

    document.getElementById('emiDetailDeleteBtn').addEventListener('click', () => {
      if (!selectedEmiId) return;
      if (!confirm('Delete this EMI?')) return;
      data.emis = data.emis.filter((x) => x.id !== selectedEmiId);
      saveData(data);
      emiDetailModal.hide();
      renderAll();
      showToast('EMI deleted');
    });

    // Bill category & recharge preview listeners
    document.getElementById('billCat').addEventListener('change', updateBillCategoryUI);
    document.getElementById('billLastDate').addEventListener('change', updateRechargePreview);
    document.getElementById('billValidity').addEventListener('input', updateRechargePreview);
    document.getElementById('billWeekOfMonth').addEventListener('change', updateWeekdayPreview);
    document.getElementById('billWeekday').addEventListener('change', updateWeekdayPreview);

    // Bill form submit
    document.getElementById('billForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('billId').value;
      const cat = document.getElementById('billCat').value;
      const isRecharge = cat === 'Mobile Recharge';
      const isPendingWeekday = cat === 'Pending Due';
      const lastDate = isRecharge ? document.getElementById('billLastDate').value : '';
      const validity = isRecharge ? Math.max(1, Number(document.getElementById('billValidity').value) || 28) : 0;
      const weekOfMonth = isPendingWeekday ? Number(document.getElementById('billWeekOfMonth').value) : null;
      const weekday = isPendingWeekday ? Number(document.getElementById('billWeekday').value) : null;
      const nextDue = isRecharge && lastDate ? addDays(lastDate, validity) : '';

      let derivedDay = Math.min(28, Math.max(1, Number(document.getElementById('billDay').value) || 1));
      if (nextDue) {
        derivedDay = Math.min(28, Number(nextDue.split('-')[2]) || 1);
      } else if (isPendingWeekday) {
        const s = computeSummary(data, new Date());
        const calcDate = getNthWeekdayDate(s.activeDate.getFullYear(), s.activeDate.getMonth() + 1, weekOfMonth, weekday);
        derivedDay = Math.min(28, Number(calcDate.split('-')[2]) || 1);
      }

      const existingBill = id ? data.bills.find((x) => x.id === id) : null;
      const entry = {
        id: id || uid(),
        cat,
        name: document.getElementById('billName').value.trim(),
        amt: Number(document.getElementById('billAmt').value),
        day: derivedDay,
        lastDate,
        validity,
        weekOfMonth,
        weekday,
        status: existingBill && existingBill.status ? existingBill.status : {}
      };
      if (id) {
        const idx = data.bills.findIndex((x) => x.id === id);
        if (idx >= 0) data.bills[idx] = entry;
      } else {
        data.bills.push(entry);
      }
      saveData(data);
      billModal.hide();
      renderAll();
      showToast(id ? 'Bill updated' : 'Bill added');
    });

    // Loan form submit
    document.getElementById('loanForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('loanId').value;
      const existing = id ? data.loans.find((x) => x.id === id) : null;
      const entry = {
        id: id || uid(),
        who: document.getElementById('loanWho').value.trim(),
        amt: Number(document.getElementById('loanAmt').value),
        reason: document.getElementById('loanReason').value.trim(),
        note: document.getElementById('loanNote').value.trim(),
        due: document.getElementById('loanDue').value,
        forBills: document.getElementById('loanForBills').checked,
        repaid: existing ? Boolean(existing.repaid) : false
      };
      if (id) {
        const idx = data.loans.findIndex((x) => x.id === id);
        if (idx >= 0) data.loans[idx] = entry;
      } else {
        data.loans.push(entry);
      }
      saveData(data);
      loanModal.hide();
      renderAll();
      showToast(id ? 'Borrowing updated' : 'Borrowing added');
    });

    // Salary received toggle on Home hero card
    document.getElementById('salaryToggleBtn').addEventListener('click', () => {
      const s = computeSummary(data, new Date());
      data.salaryStatus = data.salaryStatus || {};
      if (data.salaryStatus[s.curMonth]) {
        delete data.salaryStatus[s.curMonth];
        showToast('Salary removed from balance');
      } else {
        if (!data.salary || data.salary <= 0) {
          showToast('Set your Monthly Salary in Settings first');
          return;
        }
        data.salaryStatus[s.curMonth] = data.salary;
        showToast(`Salary ${fmtMoney(data.salary)} added to balance`);
      }
      saveData(data);
      renderAll();
    });

    // Settings form submit
    document.getElementById('settingsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      data.openingBal = Number(document.getElementById('setOpeningBal').value) || 0;
      data.salary = Math.max(0, Number(document.getElementById('setSalary').value) || 0);
      data.salDay = Math.min(28, Math.max(1, Number(document.getElementById('setSalDay').value) || 5));
      data.save = Math.max(0, Number(document.getElementById('setSave').value) || 0);
      data.aside = Math.max(0, Number(document.getElementById('setAside').value) || 0);
      data.startMonth = document.getElementById('setStartMonth').value;
      saveData(data);
      renderAll();
      showToast('Settings saved');
    });

    // Export JSON backup
    document.getElementById('exportBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gap-backup-${toDateKey(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Backup exported');
    });

    // Restore JSON backup
    document.getElementById('importFile').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON');
          data = {
            salary: Number(parsed.salary) || 0,
            salDay: Math.min(28, Math.max(1, Number(parsed.salDay) || 5)),
            save: Number(parsed.save) || 0,
            aside: Number(parsed.aside) || 0,
            emis: Array.isArray(parsed.emis) ? parsed.emis : [],
            bills: Array.isArray(parsed.bills) ? parsed.bills : [],
            exps: Array.isArray(parsed.exps) ? parsed.exps : [],
            loans: Array.isArray(parsed.loans) ? parsed.loans : []
          };
          saveData(data);
          renderAll();
          showToast('Backup restored');
        } catch (err) {
          alert('Could not restore backup: invalid JSON file.');
        } finally {
          e.target.value = '';
        }
      };
      reader.readAsText(file);
    });

    // Delegated list click handlers
    document.body.addEventListener('click', (e) => {
      const delExp = e.target.closest('[data-del-exp]');
      if (delExp) {
        if (confirm('Delete this expense?')) {
          const id = delExp.dataset.delExp;
          data.exps = data.exps.filter((x) => x.id !== id);
          saveData(data);
          renderAll();
          showToast('Expense deleted');
        }
        return;
      }

      const viewEmi = e.target.closest('[data-view-emi]');
      if (viewEmi) {
        openEmiDetail(viewEmi.dataset.viewEmi);
        return;
      }

      const emiReceived = e.target.closest('[data-emi-received]');
      if (emiReceived) {
        const emi = data.emis.find((x) => x.id === emiReceived.dataset.emiReceived);
        if (emi) {
          const s = computeSummary(data, new Date());
          emi.status = emi.status || {};
          const cur = emi.status[s.curMonth] || {};
          cur.received = !cur.received;
          emi.status[s.curMonth] = cur;
          saveData(data);
          renderAll();
          showToast(cur.received ? 'Marked as received' : 'Marked as pending');
        }
        return;
      }

      const emiPaid = e.target.closest('[data-emi-paid]');
      if (emiPaid) {
        const emi = data.emis.find((x) => x.id === emiPaid.dataset.emiPaid);
        if (emi) {
          const s = computeSummary(data, new Date());
          emi.status = emi.status || {};
          const cur = emi.status[s.curMonth] || {};
          cur.paid = !cur.paid;
          emi.status[s.curMonth] = cur;
          saveData(data);
          renderAll();
          showToast(cur.paid ? 'Marked as paid' : 'Marked as unpaid');
        }
        return;
      }

      const billPaid = e.target.closest('[data-bill-paid]');
      if (billPaid) {
        const bill = data.bills.find((x) => x.id === billPaid.dataset.billPaid);
        if (bill) {
          const s = computeSummary(data, new Date());
          bill.status = bill.status || {};
          bill.status[s.curMonth] = !bill.status[s.curMonth];
          saveData(data);
          renderAll();
          showToast(bill.status[s.curMonth] ? 'Bill marked as paid' : 'Bill marked as pending');
        }
        return;
      }

      const editBill = e.target.closest('[data-edit-bill]');
      if (editBill) {
        const bill = data.bills.find((x) => x.id === editBill.dataset.editBill);
        if (bill) openBillModal(bill);
        return;
      }

      const delBill = e.target.closest('[data-del-bill]');
      if (delBill) {
        if (confirm('Delete this bill?')) {
          const id = delBill.dataset.delBill;
          data.bills = data.bills.filter((x) => x.id !== id);
          saveData(data);
          renderAll();
          showToast('Bill deleted');
        }
        return;
      }

      const repayLoan = e.target.closest('[data-repay-loan]');
      if (repayLoan) {
        const loan = data.loans.find((x) => x.id === repayLoan.dataset.repayLoan);
        if (loan) {
          loan.repaid = true;
          saveData(data);
          renderAll();
          showToast('Marked as repaid');
        }
        return;
      }

      const undoLoan = e.target.closest('[data-undo-loan]');
      if (undoLoan) {
        const loan = data.loans.find((x) => x.id === undoLoan.dataset.undoLoan);
        if (loan) {
          loan.repaid = false;
          saveData(data);
          renderAll();
          showToast('Moved back to open');
        }
        return;
      }

      const editLoan = e.target.closest('[data-edit-loan]');
      if (editLoan) {
        const loan = data.loans.find((x) => x.id === editLoan.dataset.editLoan);
        if (loan) openLoanModal(loan);
        return;
      }

      const delLoan = e.target.closest('[data-del-loan]');
      if (delLoan) {
        if (confirm('Delete this borrowing?')) {
          const id = delLoan.dataset.delLoan;
          data.loans = data.loans.filter((x) => x.id !== id);
          saveData(data);
          renderAll();
          showToast('Borrowing deleted');
        }
        return;
      }
    });

    // PWA Install Prompt
    const installBtn = document.getElementById('installPwaBtn');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      installBtn.classList.remove('d-none');
    });

    installBtn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installBtn.classList.add('d-none');
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service worker registration failed:', err);
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    emiModal = new bootstrap.Modal(document.getElementById('emiModal'));
    emiDetailModal = new bootstrap.Modal(document.getElementById('emiDetailModal'));
    billModal = new bootstrap.Modal(document.getElementById('billModal'));
    loanModal = new bootstrap.Modal(document.getElementById('loanModal'));
    appToast = new bootstrap.Toast(document.getElementById('appToast'), { delay: 2000 });

    applyTheme(loadTheme());
    bindEvents();
    renderAll();
    registerServiceWorker();
  });
})();
