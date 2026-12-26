(function () {
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function toMonthKey(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
  }

  function toDateKey(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function parseMonth(monthStr) {
    const [y, m] = String(monthStr || '').split('-').map(Number);
    if (!y || !m) return null;
    return { y, m }; // m is 1..12
  }

  function monthDiffInclusive(firstStr, lastStr) {
    const f = parseMonth(firstStr);
    const l = parseMonth(lastStr);
    if (!f || !l) return 0;
    const diff = (l.y - f.y) * 12 + (l.m - f.m) + 1;
    return Math.max(0, diff);
  }

  function monthIndex(y, m) {
    return y * 12 + (m - 1);
  }

  function getEmiStats(emi, now = new Date()) {
    const totalMonths = monthDiffInclusive(emi.first, emi.last);
    const f = parseMonth(emi.first);
    const l = parseMonth(emi.last);
    const dueDay = Number(emi.day) || 1;
    const emiAmt = Number(emi.emi) || 0;
    const loanAmt = Number(emi.loan) || 0;

    let paidMonths = 0;
    if (f && l && totalMonths > 0) {
      const startIdx = monthIndex(f.y, f.m);
      const curIdx = monthIndex(now.getFullYear(), now.getMonth() + 1);
      if (curIdx > startIdx + totalMonths - 1) {
        paidMonths = totalMonths;
      } else if (curIdx >= startIdx) {
        paidMonths = curIdx - startIdx;
        if (now.getDate() >= dueDay) {
          paidMonths += 1;
        }
      }
      paidMonths = Math.max(0, Math.min(totalMonths, paidMonths));
    }

    const remainingMonths = Math.max(0, totalMonths - paidMonths);
    const isClosed = totalMonths > 0 && remainingMonths === 0;
    const totalPayable = totalMonths * emiAmt;
    const totalInterest = totalPayable - loanAmt;
    const amountPaid = paidMonths * emiAmt;
    const amountLeft = remainingMonths * emiAmt;

    return {
      totalMonths,
      paidMonths,
      remainingMonths,
      isClosed,
      totalPayable,
      totalInterest,
      amountPaid,
      amountLeft
    };
  }

  function isEmiActiveInMonth(emi, year, month1to12) {
    const f = parseMonth(emi.first);
    const l = parseMonth(emi.last);
    if (!f || !l) return false;
    const idx = monthIndex(year, month1to12);
    return idx >= monthIndex(f.y, f.m) && idx <= monthIndex(l.y, l.m);
  }

  function defaultRepayDate(salDay, now = new Date()) {
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const day = Math.min(28, Math.max(1, Number(salDay) || 5));
    nextMonth.setDate(day);
    return toDateKey(nextMonth);
  }

  function getActiveDate(data, realNow = new Date()) {
    const curMonth = toMonthKey(realNow);
    const startMonth = data.startMonth;
    if (startMonth && startMonth > curMonth) {
      const p = parseMonth(startMonth);
      if (p) {
        return { date: new Date(p.y, p.m - 1, 1), isUpcoming: true };
      }
    }
    return { date: realNow, isUpcoming: false };
  }

  function addDays(dateStr, days) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return '';
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + (Number(days) || 0));
    return toDateKey(dt);
  }

  function getNthWeekdayDate(year, month1to12, weekNum, weekday) {
    // weekNum: 1..4 for 1st..4th, 5 for Last; weekday: 0 (Sun)..6 (Sat)
    const w = Number(weekday);
    const n = Number(weekNum);
    if (n === 5) {
      const lastDay = new Date(year, month1to12, 0);
      const diff = (lastDay.getDay() - w + 7) % 7;
      lastDay.setDate(lastDay.getDate() - diff);
      return toDateKey(lastDay);
    }
    const first = new Date(year, month1to12 - 1, 1);
    const offset = (w - first.getDay() + 7) % 7;
    first.setDate(1 + offset + (n - 1) * 7);
    return toDateKey(first);
  }

  function daysUntil(dateStr, fromDate = new Date()) {
    if (!dateStr) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return null;
    const target = new Date(y, m - 1, d);
    const base = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
    return Math.round((target - base) / 86400000);
  }

  function nextRechargeDate(bill) {
    if (bill.cat !== 'Mobile Recharge' || !bill.lastDate) return '';
    return addDays(bill.lastDate, Number(bill.validity) || 28);
  }

  function computeSummary(data, realNow = new Date()) {
    const active = getActiveDate(data, realNow);
    const now = active.date;
    const isUpcoming = active.isUpcoming;

    const curMonth = toMonthKey(now);
    const todayStr = toDateKey(realNow);
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysRemaining = isUpcoming ? daysInMonth : Math.max(1, daysInMonth - realNow.getDate() + 1);

    // Active EMIs for the active month (closed EMIs and others' EMIs do not deduct from salary)
    let emiTotal = 0;
    let othersEmiMonthlyTotal = 0;
    let othersEmiPendingCollect = 0;
    let othersEmiReceivedTotal = 0;
    let othersEmiPaidTotal = 0;
    data.emis.forEach((emi) => {
      if (emi.forOther) {
        const stAll = emi.status || {};
        Object.values(stAll).forEach((m) => {
          if (m && m.received) othersEmiReceivedTotal += Number(emi.emi) || 0;
          if (m && m.paid) othersEmiPaidTotal += Number(emi.emi) || 0;
        });
      }
      if (isEmiActiveInMonth(emi, now.getFullYear(), now.getMonth() + 1)) {
        const stats = getEmiStats(emi, now);
        if (!stats.isClosed || isUpcoming) {
          if (emi.forOther) {
            othersEmiMonthlyTotal += Number(emi.emi) || 0;
            const st = (emi.status && emi.status[curMonth]) || {};
            if (!st.received) {
              othersEmiPendingCollect += Number(emi.emi) || 0;
            }
          } else {
            emiTotal += Number(emi.emi) || 0;
          }
        }
      }
    });
    const combinedEmiTotal = emiTotal + othersEmiMonthlyTotal;

    const othersHeldInAccount = othersEmiReceivedTotal - othersEmiPaidTotal;
    const openingBal = Number(data.openingBal) || 0;
    const salaryCreditedThisMonth = Boolean(data.salaryStatus && data.salaryStatus[curMonth]);
    const totalSalaryCredited = Object.entries(data.salaryStatus || {})
      .reduce((sum, [, val]) => sum + (val === true ? (Number(data.salary) || 0) : (Number(val) || 0)), 0);
    const allSpent = data.exps.reduce((sum, e) => sum + (Number(e.amt) || 0), 0);
    const accountBalance = openingBal + totalSalaryCredited + othersHeldInAccount - allSpent;

    // Bills & recharge total
    const billsTotal = data.bills.reduce((sum, b) => sum + (Number(b.amt) || 0), 0);

    // Current month expenses & today's spent
    const monthExps = data.exps.filter((e) => String(e.date || '').startsWith(curMonth));
    const spentMonth = monthExps.reduce((sum, e) => sum + (Number(e.amt) || 0), 0);
    const spentToday = monthExps
      .filter((e) => e.date === todayStr)
      .reduce((sum, e) => sum + (Number(e.amt) || 0), 0);

    // Other repayments: borrowings NOT used for bills, unpaid, due this month or overdue
    const otherRepayments = data.loans
      .filter((l) => !l.repaid && !l.forBills)
      .filter((l) => {
        if (!l.due) return false;
        const dueMonth = l.due.slice(0, 7);
        return dueMonth === curMonth || l.due < todayStr;
      })
      .reduce((sum, l) => sum + (Number(l.amt) || 0), 0);

    const salary = Number(data.salary) || 0;
    const saveTarget = Number(data.save) || 0;
    const aside = Number(data.aside) || 0;
    const salDay = Math.min(28, Math.max(1, Number(data.salDay) || 5));

    const leftThisMonth = salary - emiTotal - billsTotal - otherRepayments - saveTarget - spentMonth;
    const dailyLimit = Math.max(0, (leftThisMonth + spentToday) / daysRemaining);

    // Gap: next month's EMIs and bills due on or before salary day - amount kept aside, min 0
    const nextDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const nextY = nextDate.getFullYear();
    const nextM = nextDate.getMonth() + 1;

    const dueDaysNextMonth = new Set();
    let earlyDueTotal = 0;

    data.emis.forEach((emi) => {
      if (emi.forOther) return;
      if (isEmiActiveInMonth(emi, nextY, nextM)) {
        const d = Number(emi.day) || 1;
        dueDaysNextMonth.add(d);
        if (d <= salDay) {
          earlyDueTotal += Number(emi.emi) || 0;
        }
      }
    });

    data.bills.forEach((bill) => {
      if (bill.cat === 'Mobile Recharge' && bill.lastDate) {
        const nextDue = nextRechargeDate(bill);
        if (nextDue) {
          const [ny, nm, nd] = nextDue.split('-').map(Number);
          if (ny === nextY && nm === nextM) {
            dueDaysNextMonth.add(nd);
            if (nd <= salDay) {
              earlyDueTotal += Number(bill.amt) || 0;
            }
          }
          return;
        }
      }
      const d = Number(bill.day) || 1;
      dueDaysNextMonth.add(d);
      if (d <= salDay) {
        earlyDueTotal += Number(bill.amt) || 0;
      }
    });

    const gap = Math.max(0, earlyDueTotal - aside);

    return {
      activeDate: now,
      isUpcoming,
      curMonth,
      todayStr,
      othersEmiPendingCollect,
      othersHeldInAccount,
      openingBal,
      salaryCreditedThisMonth,
      accountBalance,
      daysInMonth,
      daysRemaining,
      salary,
      salDay,
      saveTarget,
      aside,
      emiTotal,
      othersEmiMonthlyTotal,
      combinedEmiTotal,
      billsTotal,
      otherRepayments,
      monthExps,
      spentMonth,
      spentToday,
      leftThisMonth,
      dailyLimit,
      earlyDueTotal,
      gap,
      dueDaysNextMonth
    };
  }

  window.GapCalc = {
    pad2,
    toMonthKey,
    toDateKey,
    addDays,
    getNthWeekdayDate,
    daysUntil,
    nextRechargeDate,
    monthDiffInclusive,
    getEmiStats,
    defaultRepayDate,
    computeSummary
  };
})();
