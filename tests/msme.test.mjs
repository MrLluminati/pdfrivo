import assert from 'node:assert/strict';
import test from 'node:test';
import { MSME } from '../assets/msme/model.js';
import { MSMEReports } from '../assets/msme/report.js';
import { MSMEXlsx } from '../assets/msme/xlsx.js';
import JSZip from 'jszip';

test('MSME preserves invoice terms, date cutoff, receipt order, and report totals', async () => {
  const invoice = fields => MSME.record('invoices', fields);
  const matter = {
    name: 'Synthetic QA',
    asOf: '2024-07-14',
    creditDays: 15,
    invoices: [
      invoice({ invoice: 'TEST-2', date: '2024-04-02', amount: '600', creditDays: 45 }),
      invoice({ invoice: 'TEST-1', date: '2024-04-01', amount: '1000' }),
      invoice({ invoice: 'AFTER', date: '2024-08-01', amount: '600', interestStart: '2024-09-01' }),
    ],
    receipts: [MSME.record('receipts', { date: '2024-06-10', amount: '1200' })],
    rates: [
      MSME.record('rates', { date: '2024-01-01', bankRate: 6 }),
      MSME.record('rates', { date: '2024-06-01', bankRate: 5 }),
    ],
  };
  const result = MSME.calculate(matter);
  assert.deepEqual(result.receipts[0].allocations.map(({ invoice, amount }) => [invoice, amount]), [
    ['TEST-1', 100000],
    ['TEST-2', 20000],
  ]);
  assert.deepEqual(result.rows.map(({ begins }) => new Date(begins * MSME.dayMs).toISOString().slice(0, 10)), [
    '2024-04-17', '2024-05-18', '2024-09-01',
  ]);
  assert.equal(result.rows.filter(row => !row.excluded).length, 2);
  assert.equal(result.principal, 40000);
  const firstPaid = 1000 * ((1 + 0.18 / 12) ** (12 * 45 / 365) * (1 + 0.15 / 12) ** (12 * 10 / 365) - 1);
  const secondPaid = 200 * ((1 + 0.18 / 12) ** (12 * 14 / 365) * (1 + 0.15 / 12) ** (12 * 10 / 365) - 1);
  const secondOpen = 400 * ((1 + 0.18 / 12) ** (12 * 14 / 365) * (1 + 0.15 / 12) ** (12 * 44 / 365) - 1);
  assert.ok(Math.abs(result.totalDue - (400 + firstPaid + secondPaid + secondOpen)) < 1e-8);

  const report = MSMEReports.snapshot(matter, result, true);
  assert.equal(report.periods.rows.length, 6);
  const xlsx = await JSZip.loadAsync(await MSMEXlsx.workbook(report));
  assert.match(await xlsx.file('xl/workbook.xml').async('string'), /Rate periods/);
  assert.match(await xlsx.file('xl/worksheets/sheet2.xml').async('string'), /TEST-1.*After cutoff/s);
  assert.equal(report.allocations.title, 'Invoice allocations by receipt');
});
