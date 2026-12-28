import { describe, expect, it } from 'vitest';
import { toCsv, type CsvFormat } from '../../domain/csv';
import type { Quote } from '../../domain/quote';
import { ledgerReport, profitReport, quoteReport } from '../../domain/reports';
import {
  buildAccount,
  buildClient,
  buildItem,
  buildJob,
  buildQuote,
  buildSection,
} from '../../domain/testing/builders';
import { createI18n } from '../../i18n';
import { ledgerTable, profitTable, quoteTable } from './tables';

const tr = createI18n('tr');
const TODAY = '2026-06-01';
const COST = 777_31;
const item = buildItem({ unitPrice: 1_000_00, taxRateBps: 2_000, unitCost: COST });
const quote: Quote = buildQuote({
  status: 'approved',
  revision: 2,
  title: '=HYPERLINK("http://x.example";"Tıkla")',
  client: buildClient({ company: 'Çınar; Kahve', taxNumber: '0123456789' }).party,
  bank: buildAccount(),
  withholding: { enabled: true, rateBps: 2_000 },
  sections: [buildSection([item])],
  sentAt: '2026-01-06T09:00:00.000Z',
});
const job = buildJob({
  payments: [
    {
      ...{ id: 'p', stageId: null, paidOn: '2026-02-01' },
      received: { amount: 400_50, currency: 'TRY' as const },
    },
  ],
  actuals: [{ itemId: item.id, time: { quantityMilli: 1_500, unit: 'hour' }, extraCost: null }],
});
/** As pairs of heading and value, for every row. */
const read = (table: Parameters<typeof toCsv>[0], format: CsvFormat = 'excelTr') =>
  table
    .slice(1)
    .map((row) =>
      Object.fromEntries(
        row.map((cell, index) => [
          toCsv([[table[0]?.[index] ?? cell]], format).trim(),
          toCsv([[cell]], format).slice(1, -2),
        ]),
      ),
    );

const quotes = () =>
  quoteTable(quoteReport([quote], { period: null, outcome: null, today: TODAY }), tr);
const ledger = () => ledgerTable(ledgerReport([quote], [job], { period: null, today: TODAY }), tr);
const profit = (jobs = [job]) =>
  profitTable(profitReport([quote], jobs, { period: null, workdayMilli: 8_000 }), tr);

describe('the tables', () => {
  it('say what the amounts of a quote are', () => {
    expect(read(quotes())).toEqual([
      {
        'Teklif no': 'TKL-2026-001-R2',
        'Teklif başlığı': '"\'=HYPERLINK(""http://x.example"";""Tıkla"")"',
        Müşteri: '"Çınar; Kahve"',
        'Vergi / T.C. kimlik no': "'0123456789",
        Durum: 'Onaylandı',
        'Düzenlenme tarihi': '2026-01-05',
        'Son geçerlilik tarihi': '2026-02-04',
        'Gönderilme tarihi': '2026-01-06',
        'Karar tarihi': '',
        'Para birimi': 'TRY',
        'Net toplam (KDV hariç)': '1000,00',
        KDV: '200,00',
        Stopaj: '200,00',
        'Ödenecek toplam (KDV dahil)': '1000,00',
      },
    ]);
  });

  it('keep what was paid apart from what is left', () => {
    expect(read(ledger())).toMatchObject([
      {
        ...{ Tarih: '2026-02-01', Tür: 'Ödeme', 'Ödeme adı': 'Tamamı' },
        ...{ 'Ödenen (KDV dahil)': '400,50', 'Kalan (KDV dahil)': '' },
      },
      {
        ...{ Tarih: TODAY, Tür: 'Kalan', 'Ödeme adı': '' },
        ...{ 'Ödenen (KDV dahil)': '', 'Kalan (KDV dahil)': '599,50' },
      },
    ]);
  });

  it('compare estimate and reality, with a loss as a negative number', () => {
    expect(read(profit())).toMatchObject([
      {
        'Gelir (KDV hariç)': '1000,00',
        'Tahmini maliyet': '777,31',
        'Tahmini kâr': '222,69',
        'Tahmini marj (%)': '22,27',
        'Gerçekleşen maliyet': '1165,97',
        'Gerçekleşen kâr': '-165,97',
        'Gerçekleşen marj (%)': '-16,60',
        'Tahmini süre (saat)': '1,00',
        'Gerçekleşen süre (saat)': '1,50',
        'Süre sapması (%)': '50,00',
        'Saat başına kâr': '-110,65',
      },
    ]);
    expect(read(profit([]))).toMatchObject([
      { 'Tahmini kâr': '222,69', 'Gerçekleşen kâr': '', 'Gerçekleşen süre (saat)': '' },
    ]);
  });

  it('have costs only in the internal report, and no bank account in any', () => {
    for (const table of [quotes(), ledger()]) {
      expect(toCsv(table, 'international')).not.toMatch(/777\.31|222\.69|maliyet|kâr/i);
    }
    for (const table of [quotes(), ledger(), profit()]) {
      expect(toCsv(table, 'international').replaceAll(' ', '')).not.toMatch(/TR33|IBAN/i);
      expect(new Set(table.map((row) => row.length)).size).toBe(1);
    }
  });
});
