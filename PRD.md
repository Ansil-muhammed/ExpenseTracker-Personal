# Gap: Product Requirements Document

Version 1.0, 26 December 2026. Describes the current build, `gap.html`.

## 1. Overview

Gap is a phone-first personal expense tracker for a single user. It runs as one HTML file.

## 2. Problem

Salary arrives by the 5th, but most EMIs fall due on the 1st or 2nd. The user borrows at month end to pay them and repays once salary arrives. Gap makes this shortfall visible ahead of time and helps plan spending and savings.

## 3. Goals

- Record daily expenses quickly with one hand.
- Track EMIs, bills, recharges and borrowings.
- Show what is left this month and what can be spent today.
- Show the shortfall before next month's salary.

Out of scope: login, server, cloud sync, bank or UPI integration, notifications, multiple users.

## 4. Features

### 4.1 Navigation

Floating bottom bar with five tabs: Home, Spend, EMIs, Borrowed, Settings. Each has an icon, hover effect and active highlight.

### 4.2 Home dashboard

- Gradient card: amount left this month and salary.
- Colour tiles: EMIs, bills and recharge, spent, savings target.
- Today: daily limit, amount spent, progress bar (warning colour when over).
- Gap card: shortfall before next month's salary, with a day 1 to 14 strip.
- To repay: open borrowings by due date; overdue amounts highlighted.

### 4.3 Expenses

- Fields: amount, category, UPI or Cash, date, note.
- Categories: Food, Travel, Groceries, Shopping, Health, Entertainment, Family, Other.
- Current month list, category totals with bars, delete with confirmation.

### 4.4 EMIs

- Fields: name, loan amount, monthly EMI, due day, first EMI month, last EMI month.
- Detail view: loan amount, EMI, first and last EMI, total months, paid, remaining, amount paid, amount left, total payable, total interest.
- Edit and delete. Finished EMIs show as Closed and leave the totals.

### 4.5 Bills and recharge

Name, amount, due day. Repeats every month. Add, edit, delete.

### 4.6 Borrowings

- Fields: lender, amount, reason, note, repay-by date, "Used to pay EMIs or bills".
- Default repay-by date: salary day of next month.
- Mark repaid, undo, edit, delete.

### 4.7 Settings and backup

Monthly salary, salary day (1 to 28), savings target, amount kept aside for next month's early EMIs. Export and restore a JSON backup.

## 5. Calculation rules

| Value | Rule |
|---|---|
| Total months | First to last EMI month, inclusive |
| Months paid | Counted from the date; an EMI counts as paid from its due day |
| Total payable | Total months × EMI |
| Total interest | Total payable − loan amount |
| Other repayments | Borrowings not used for bills, due this month, plus unpaid overdue ones |
| Left this month | Salary − EMIs − bills − other repayments − savings target − spent |
| Daily limit | (Left + spent today) ÷ days remaining including today, minimum 0 |
| Gap | Next month's EMIs and bills due on or before salary day − amount kept aside, minimum 0 |

Borrowings used for bills are not subtracted again, because repaying them takes the place of paying those bills.

## 6. Data model

Stored in `localStorage` under `gap-data`.

| Key | Fields |
|---|---|
| Settings | `salary`, `salDay`, `save`, `aside` |
| `emis` | `id`, `name`, `loan`, `emi`, `day`, `first`, `last` |
| `bills` | `id`, `name`, `amt`, `day` |
| `exps` | `id`, `amt`, `cat`, `mode`, `date`, `note` |
| `loans` | `id`, `who`, `amt`, `reason`, `note`, `due`, `forBills`, `repaid` |

## 7. Technical requirements

- HTML, CSS and vanilla JavaScript in one file, no external libraries.
- Works on mobile browsers, with light and dark mode.
- Hosted on any static host and added to the home screen.

## 8. Known limitations

- Data stays in one browser; clearing browser data deletes it unless backed up.
- EMIs are assumed to be paid on time.
- Bills have no paid or unpaid status.
- Expenses cannot be edited, only deleted and re-added.
- The kept-aside amount is updated by hand.
- No offline support for the hosted version.

## 9. Acceptance checks

- Data remains after closing and reopening the app.
- An EMI's paid and remaining months add up to its total.
- A finished EMI no longer reduces the balance.
- Restoring a backup brings back all entries.

## 10. Possible next steps

Offline install (PWA), expense editing, due-date reminders, monthly history, bill paid status.
