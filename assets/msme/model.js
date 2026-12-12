"use strict";
export const MSME = (() => {
  const dayMs = 86_400_000;
  const day = value => Date.parse(value + "T00:00:00Z") / dayMs;
  const dateOk = value =>
    typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) &&
    value >= "1900-01-01" && Number.isFinite(day(value)) &&
    new Date(day(value) * dayMs).toISOString().slice(0, 10) === value;
  const id = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
  const text = (value, limit = 240) => String(value ?? "").trim().slice(0, limit);

  function asPaise(value) {
    const s = String(value ?? "").trim().replace(/^₹\s*/, "");
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(s)) {
      throw new Error("Enter a positive amount in rupees, with up to two decimal places.");
    }
    const [whole, decimal = ""] = s.replaceAll(",", "").split(".");
    const cents = Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
    if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error("Enter a positive amount within the supported range.");
    return cents;
  }

  function paiseDecimal(amount) {
    return Math.floor(amount / 100) + "." + String(amount % 100).padStart(2, "0");
  }

  function sourceUrl(value) {
    const url = text(value, 1000);
    if (url === "") return "";
    try {
      if (new URL(url).protocol === "https:") return url;
    } catch { /* Show a field error for unparseable URLs. */ }
    throw new Error("Enter an HTTPS source link.");
  }

  const invoiceCreditRange = {min:15, max:45};

  function invoiceTerm(fields) {
    const interestStart = text(fields.interestStart, 20);
    const raw = text(fields.creditDays);
    if (raw && (!/^\d+$/.test(raw) || Number(raw) < invoiceCreditRange.min || Number(raw) > invoiceCreditRange.max)) {
      throw new Error("Choose an invoice credit period from 15 to 45 days.");
    }
    if (interestStart && (!dateOk(interestStart) || interestStart < fields.date)) {
      throw new Error("The interest start date must be on or after the invoice date.");
    }
    if (raw && interestStart) throw new Error("Choose either credit days or a specific interest start date.");
    return {creditDays: raw ? Number(raw) : null, interestStart};
  }

  function interestDay(invoice, defaultDays) {
    if (invoice.interestStart) return day(invoice.interestStart);
    const creditDays = invoice.creditDays ?? defaultDays;
    return Number.isInteger(creditDays) ? day(invoice.date) + creditDays + 1 : null;
  }

  function record(type, fields, preservedId = id()) {
    const date = text(fields.date, 20);
    if (!dateOk(date)) throw new Error("Enter a valid date.");
    if (type === "invoices") {
      const invoice = text(fields.invoice, 100);
      if (!invoice) throw new Error("Enter the invoice number.");
      return {id: preservedId, date, invoice, paise: asPaise(fields.amount), ...invoiceTerm({...fields,date})};
    }
    if (type === "receipts") {
      return {id: preservedId, date, paise: asPaise(fields.amount), reference: text(fields.reference)};
    }
    const rateText = String(fields.bankRate ?? "").trim().replace(/%$/, "").trim();
    if (!/^\d+(?:\.\d{1,6})?$/.test(rateText) || Number(rateText) >= 100) {
      throw new Error("Enter the RBI bank rate as a percentage between 0 and 100, such as 5.50.");
    }
    return {id: preservedId, date, bankRate: Number(rateText), notice: text(fields.notice), sourceUrl: sourceUrl(fields.sourceUrl)};
  }

  function ensureUnique(type, records) {
    if (type === "receipts") return;
    const keys = new Set();
    for (const row of records) {
      const key = type === "invoices" ? row.date + "|" + row.invoice.toLowerCase() : row.date;
      if (keys.has(key)) {
        throw new Error(type === "invoices" ? "Invoice " + row.invoice + " is already recorded for that date." : "A bank rate is already recorded for " + row.date + ".");
      }
      keys.add(key);
    }
  }

  function settings(fields) {
    const name = text(fields.name), respondent = text(fields.respondent), asOf = text(fields.asOf, 20);
    const reference = text(fields.reference);
    if (!name) throw new Error("Enter a matter name.");
    if (!dateOk(asOf)) throw new Error("Enter a valid calculation date.");
    const raw = String(fields.creditDays ?? "").trim();
    if (raw === "") return {name, respondent, reference, asOf, creditDays: null};
    if (!/^\d+$/.test(raw) || Number(raw) > 45) throw new Error("Enter a credit period from 0 to 45 whole days.");
    return {name, respondent, reference, asOf, creditDays: Number(raw)};
  }

  function normalizeMatter(data) {
    if (!data || typeof data !== "object") throw new Error("This backup does not contain a matter.");
    const result = {id: id(), ...settings(data), demo: data.demo === true};
    for (const type of ["invoices", "receipts", "rates"]) {
      if (!Array.isArray(data[type])) throw new Error("This backup is missing " + type + ".");
      result[type] = data[type].map(row => {
        if (!row || typeof row !== "object") throw new Error("A backup record is invalid.");
        if (type !== "rates" && (!Number.isSafeInteger(row.paise) || row.paise <= 0)) throw new Error("A backup amount is invalid.");
        return record(type, {...row, amount: row.paise === undefined ? "" : paiseDecimal(row.paise)});
      });
      ensureUnique(type, result[type]);
    }
    return result;
  }

  // A rate applies through the day before the next RBI effective date.
  function accrual(amount, begins, ends, periods, onPeriod) {
    if (amount === 0 || ends < begins) return 0;
    const principal = amount / 100;
    let factor = 1;
    for (let i = 0; i < periods.length; i++) {
      const from = Math.max(begins, periods[i].start);
      const to = Math.min(ends + 1, periods[i + 1]?.start ?? ends + 1);
      if (to <= from) continue;
      const previous = factor;
      factor *= (1 + periods[i].bankRate / 400) ** (12 * (to - from) / 365);
      if (onPeriod) onPeriod({
        from, through: to - 1, days: to - from, rate: periods[i].bankRate,
        notice: periods[i].notice, opening: principal * previous,
        interest: principal * (factor - previous), closing: principal * factor
      });
    }
    return principal * (factor - 1);
  }

  function calculate(matter) {
    if (!dateOk(matter.asOf)) return {error: "Set the calculation date."};
    if (matter.invoices.length === 0) return {error: "Add at least one invoice to calculate interest."};
    const cutoff = day(matter.asOf);
    const rows = [...matter.invoices].sort((a, b) => a.date.localeCompare(b.date)).map(row => ({
      ...row, issued: day(row.date),
      begins: interestDay(row,matter.creditDays),
      paid: 0, balance: row.paise, paidInterest: 0, outstandingInterest: 0,
    }));
    if (rows.some(row => row.begins === null)) {
      return {error:"Set a default credit period or choose a credit period for each invoice."};
    }
    const periods = [...matter.rates].sort((a, b) => a.date.localeCompare(b.date))
      .map(row => ({...row, start: day(row.date)}));
    const earliest = rows.reduce((first, row) => row.issued <= cutoff ? Math.min(first, row.begins) : first, Infinity);
    if (earliest <= cutoff && (!periods.length || periods[0].start > earliest)) {
      return {error: "Add the RBI bank rate in effect on the first interest date."};
    }
    if (!Number.isSafeInteger(rows.reduce((sum, row) => sum + row.paise, 0))) {
      return {error: "The combined invoice amount is too large to calculate precisely."};
    }

    let cursor = 0;
    const receipts = [...matter.receipts].sort((a, b) => a.date.localeCompare(b.date)).map(source => {
      const receiptDay = day(source.date);
      const result = {...source, applied: 0, unapplied: 0, interest: 0, excluded: receiptDay > cutoff, allocations: []};
      if (result.excluded) return result;
      let left = source.paise;
      while (left > 0 && cursor < rows.length && rows[cursor].issued <= receiptDay) {
        const invoice = rows[cursor];
        const part = Math.min(invoice.balance, left);
        const accrued = accrual(part, invoice.begins, receiptDay, periods);
        invoice.balance -= part;
        invoice.paid += part;
        invoice.paidInterest += accrued;
        left -= part;
        result.applied += part;
        result.interest += accrued;
        result.allocations.push({invoiceId: invoice.id, invoice: invoice.invoice, date: invoice.date, amount: part, interest: accrued});
        if (invoice.balance === 0) cursor++;
      }
      result.unapplied = left;
      return result;
    });

    let principal = 0, settledInterest = 0, openInterest = 0, invoicePrincipal = 0, applied = 0;
    for (const row of rows) {
      row.excluded = row.issued > cutoff;
      if (row.excluded) continue;
      row.outstandingInterest = accrual(row.balance, row.begins, cutoff, periods);
      row.totalInterest = row.paidInterest + row.outstandingInterest;
      row.total = row.balance / 100 + row.totalInterest;
      principal += row.balance;
      settledInterest += row.paidInterest;
      openInterest += row.outstandingInterest;
      invoicePrincipal += row.paise;
      applied += row.paid;
    }
    const totalInterest = settledInterest + openInterest;
    if (!Number.isFinite(totalInterest)) return {error: "The interest result is outside the supported numeric range."};
    return {
      rows, receipts, periods, invoicePrincipal, applied, principal, settledInterest, openInterest, totalInterest,
      totalDue: principal / 100 + totalInterest,
      unapplied: receipts.reduce((sum, row) => sum + row.unapplied, 0)
    };
  }

  // Accepts comma or tab-separated text, including quoted fields and a UTF-8 BOM.
  function parseCsv(source) {
    const content = source.replace(/^\uFEFF/, "").trim();
    if (!content) throw new Error("Paste data or select a CSV file.");
    const firstLine = content.split(/\r?\n/, 1)[0];
    const separator = firstLine.includes("\t") ? "\t" : ",";
    const rows = [];
    let row = [], field = "", quoted = false, closed = false;
    function endField() { row.push(field.trim()); field = ""; closed = false; }
    function endRow() { endField(); if (row.some(Boolean)) rows.push(row); row = []; }
    for (let i = 0; i < content.length; i++) {
      const character = content[i];
      if (quoted) {
        if (character !== '"') field += character;
        else if (content[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (character === separator) endField();
      else if (character === "\n" || character === "\r") {
        if (character === "\r" && content[i + 1] === "\n") i++;
        endRow();
      } else if (character === '"' && !field.trim() && !closed) { quoted = true; field = ""; }
      else if (!closed || !character.trim()) field += character;
      else throw new Error("Check the quotation marks in the CSV.");
    }
    if (quoted) throw new Error("A quoted CSV field is missing its closing quotation mark.");
    endRow();
    if (rows.length < 2) throw new Error("Include a header and at least one data row.");
    return rows;
  }

  return {calculate, record, settings, ensureUnique, normalizeMatter, parseCsv, id, dateOk, dayMs, day, paiseDecimal, accrual, invoiceCreditRange, invoiceTerm, interestDay};
})();
