const Sale = require('../models/Sale');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { roundMoney, escapeCsvCell } = require('../utils/money');

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfDay(d) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

function resolveDateRange(range, fromParam, toParam) {
  const now = new Date();
  let start;
  let end = endOfDay(now);

  switch (range) {
    case 'today':
    case 'daily':
      start = startOfDay(now);
      break;
    case 'yesterday': {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      start = startOfDay(y);
      end = endOfDay(y);
      break;
    }
    case '7d':
    case 'weekly': {
      const w = new Date(now);
      w.setDate(w.getDate() - 6);
      start = startOfDay(w);
      break;
    }
    case '30d':
    case 'monthly': {
      const m = new Date(now);
      m.setDate(m.getDate() - 29);
      start = startOfDay(m);
      break;
    }
    case 'custom': {
      if (!fromParam || !toParam) {
        throw new ApiError(400, 'Custom date range requires both "from" and "to" dates.');
      }
      const parsedFrom = new Date(fromParam);
      const parsedTo = new Date(toParam);
      if (Number.isNaN(parsedFrom.getTime()) || Number.isNaN(parsedTo.getTime())) {
        throw new ApiError(400, 'Invalid date format. Use YYYY-MM-DD.');
      }
      if (parsedFrom > parsedTo) {
        throw new ApiError(400, '"From" date cannot be after "To" date.');
      }
      start = startOfDay(parsedFrom);
      end = endOfDay(parsedTo);
      break;
    }
    default:
      start = startOfDay(now);
  }

  return { start, end };
}

function formatDayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function buildReport({ start, end, cashierId = null, includeRecent = false }) {
  const match = { createdAt: { $gte: start, $lte: end } };
  if (cashierId) match.cashier = cashierId;

  const sales = await Sale.find(match).sort({ createdAt: -1 }).lean();

  let transactionCount = sales.length;
  let grossSales = 0; // total billed across orders
  let totalCollected = 0; // actual payments received
  let totalRefunds = 0;
  let totalDiscounts = 0;
  let totalVat = 0;
  let totalServiceCharge = 0;
  let outstandingBalance = 0;

  let dineInSales = 0;
  let dineInCount = 0;
  let takeawaySales = 0;
  let takeawayCount = 0;

  const paymentMethods = {
    CASH: { collected: 0, refunded: 0, net: 0, count: 0 },
    BANK_TRANSFER: { collected: 0, refunded: 0, net: 0, count: 0 },
    CARD: { collected: 0, refunded: 0, net: 0, count: 0 },
  };

  const statusCounts = {
    PENDING: 0,
    PARTIALLY_PAID: 0,
    PAID: 0,
    PARTIALLY_REFUNDED: 0,
    REFUNDED: 0,
  };

  const isSingleDay = formatDayKey(start) === formatDayKey(end);
  const seriesMap = new Map();

  if (isSingleDay) {
    for (let h = 0; h < 24; h += 1) {
      const label = `${String(h).padStart(2, '0')}:00`;
      seriesMap.set(label, { label, netRevenue: 0, transactions: 0 });
    }
  } else {
    const cursor = new Date(start);
    let safety = 0;
    while (cursor <= end && safety < 400) {
      const key = formatDayKey(cursor);
      seriesMap.set(key, { label: key, netRevenue: 0, transactions: 0 });
      cursor.setDate(cursor.getDate() + 1);
      safety += 1;
    }
  }

  const productStats = new Map();
  const cashierStats = new Map();

  for (const sale of sales) {
    const netSale = roundMoney(Math.max(0, (sale.amountPaid || 0) - (sale.refundedAmount || 0)));
    grossSales += sale.total || 0;
    totalCollected += sale.amountPaid || 0;
    totalRefunds += sale.refundedAmount || 0;
    totalDiscounts += sale.discount || 0;
    totalVat += sale.vat || 0;
    totalServiceCharge += sale.serviceCharge || 0;
    outstandingBalance += sale.balance || 0;

    // Track per-cashier breakdown
    const cKey = String(sale.cashier || sale.cashierName || 'unknown');
    const cStat = cashierStats.get(cKey) || {
      cashierId: sale.cashier ? String(sale.cashier) : '',
      cashierName: sale.cashierName || 'Unknown Staff',
      transactions: 0,
      cashCollected: 0,
      cashRefunded: 0,
      transferCollected: 0,
      transferRefunded: 0,
      cardCollected: 0,
      cardRefunded: 0,
      discounts: 0,
      refunds: 0,
      outstandingBalance: 0,
      netRevenue: 0,
    };
    cStat.transactions += 1;
    cStat.discounts += sale.discount || 0;
    cStat.refunds += sale.refundedAmount || 0;
    cStat.outstandingBalance += sale.balance || 0;
    cStat.netRevenue += netSale;

    if (statusCounts[sale.paymentStatus] !== undefined) {
      statusCounts[sale.paymentStatus] += 1;
    }

    if (sale.orderType === 'DINE_IN') {
      dineInSales += netSale;
      dineInCount += 1;
    } else {
      takeawaySales += netSale;
      takeawayCount += 1;
    }

    for (const p of sale.payments || []) {
      if (paymentMethods[p.method]) {
        paymentMethods[p.method].collected += p.amount || 0;
        paymentMethods[p.method].count += 1;
      }
      if (p.method === 'CASH') cStat.cashCollected += p.amount || 0;
      else if (p.method === 'BANK_TRANSFER') cStat.transferCollected += p.amount || 0;
      else if (p.method === 'CARD') cStat.cardCollected += p.amount || 0;
    }
    for (const r of sale.refunds || []) {
      if (paymentMethods[r.method]) {
        paymentMethods[r.method].refunded += r.amount || 0;
      }
      if (r.method === 'CASH') cStat.cashRefunded += r.amount || 0;
      else if (r.method === 'BANK_TRANSFER') cStat.transferRefunded += r.amount || 0;
      else if (r.method === 'CARD') cStat.cardRefunded += r.amount || 0;
    }
    cashierStats.set(cKey, cStat);

    const dt = new Date(sale.createdAt);
    const bucketKey = isSingleDay ? `${String(dt.getHours()).padStart(2, '0')}:00` : formatDayKey(dt);
    const bucket = seriesMap.get(bucketKey);
    if (bucket) {
      bucket.netRevenue = roundMoney(bucket.netRevenue + netSale);
      bucket.transactions += 1;
    }

    if (sale.paymentStatus !== 'REFUNDED') {
      for (const item of sale.items || []) {
        const key = String(item.productId || item.productName);
        const existing = productStats.get(key) || {
          productId: item.productId,
          productName: item.productName,
          quantity: 0,
          revenue: 0,
        };
        existing.quantity += item.quantity || 0;
        existing.revenue = roundMoney(existing.revenue + (item.total || 0));
        productStats.set(key, existing);
      }
    }
  }

  for (const key of Object.keys(paymentMethods)) {
    paymentMethods[key].collected = roundMoney(paymentMethods[key].collected);
    paymentMethods[key].refunded = roundMoney(paymentMethods[key].refunded);
    paymentMethods[key].net = roundMoney(Math.max(0, paymentMethods[key].collected - paymentMethods[key].refunded));
  }

  const netRevenue = roundMoney(Math.max(0, totalCollected - totalRefunds));
  const paidOrdersCount = sales.filter((s) => (s.amountPaid || 0) > (s.refundedAmount || 0)).length;
  const averageOrderValue = paidOrdersCount > 0 ? roundMoney(netRevenue / paidOrdersCount) : 0;

  const topProducts = [...productStats.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  const cashierBreakdown = [...cashierStats.values()]
    .map((c) => ({
      cashierId: c.cashierId,
      cashierName: c.cashierName,
      transactions: c.transactions,
      cash: roundMoney(Math.max(0, c.cashCollected - c.cashRefunded)),
      bankTransfer: roundMoney(Math.max(0, c.transferCollected - c.transferRefunded)),
      card: roundMoney(Math.max(0, c.cardCollected - c.cardRefunded)),
      discounts: roundMoney(c.discounts),
      refunds: roundMoney(c.refunds),
      outstandingBalance: roundMoney(c.outstandingBalance),
      netRevenue: roundMoney(c.netRevenue),
    }))
    .sort((a, b) => b.netRevenue - a.netRevenue);

  const result = {
    period: { from: start.toISOString(), to: end.toISOString(), isSingleDay },
    summary: {
      totalRevenue: netRevenue,
      grossSales: roundMoney(grossSales),
      totalCollected: roundMoney(totalCollected),
      totalRefunds: roundMoney(totalRefunds),
      totalDiscounts: roundMoney(totalDiscounts),
      totalVat: roundMoney(totalVat),
      totalServiceCharge: roundMoney(totalServiceCharge),
      outstandingBalance: roundMoney(outstandingBalance),
      transactionCount,
      paidOrdersCount,
      averageOrderValue,
      dineInSales: roundMoney(dineInSales),
      dineInCount,
      takeawaySales: roundMoney(takeawaySales),
      takeawayCount,
      cashRevenue: paymentMethods.CASH.net,
      bankTransferRevenue: paymentMethods.BANK_TRANSFER.net,
      cardRevenue: paymentMethods.CARD.net,
    },
    paymentBreakdown: paymentMethods,
    statusCounts,
    series: [...seriesMap.values()],
    topProducts,
    cashierBreakdown,
  };

  if (includeRecent) {
    result.recentTransactions = sales.slice(0, 8);
  }

  return result;
}

// GET /api/reports/dashboard
exports.dashboard = asyncHandler(async (req, res) => {
  const { range = 'today', from, to } = req.query;
  const { start, end } = resolveDateRange(range, from, to);
  const cashierId = req.user.role === 'CASHIER' ? req.user._id : null;
  const data = await buildReport({ start, end, cashierId, includeRecent: true });
  sendSuccess(res, { data });
});

// GET /api/reports/daily
exports.daily = asyncHandler(async (req, res) => {
  const target = req.query.date ? new Date(req.query.date) : new Date();
  if (Number.isNaN(target.getTime())) throw new ApiError(400, 'Invalid date.');
  const data = await buildReport({ start: startOfDay(target), end: endOfDay(target) });
  sendSuccess(res, { data });
});

// GET /api/reports/weekly
exports.weekly = asyncHandler(async (_req, res) => {
  const { start, end } = resolveDateRange('weekly');
  const data = await buildReport({ start, end });
  sendSuccess(res, { data });
});

// GET /api/reports/monthly
exports.monthly = asyncHandler(async (_req, res) => {
  const { start, end } = resolveDateRange('monthly');
  const data = await buildReport({ start, end });
  sendSuccess(res, { data });
});

// GET /api/reports/custom
exports.custom = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const { start, end } = resolveDateRange('custom', from, to);
  const data = await buildReport({ start, end });
  sendSuccess(res, { data });
});

// GET /api/reports/export
exports.exportCsv = asyncHandler(async (req, res) => {
  const { range = 'monthly', from, to } = req.query;
  const { start, end } = resolveDateRange(range, from, to);

  const sales = await Sale.find({ createdAt: { $gte: start, $lte: end } })
    .sort({ createdAt: -1 })
    .lean();

  const headers = [
    'Receipt Number',
    'Date & Time',
    'Order Type',
    'Table',
    'Customer Name',
    'Cashier',
    'Items Count',
    'Subtotal',
    'Discount',
    'Service Charge',
    'VAT',
    'Total',
    'Amount Paid',
    'Refunded',
    'Net Collected',
    'Balance',
    'Payment Methods',
    'Payment Status',
  ];

  const rows = sales.map((s) => {
    const methods = [...new Set((s.payments || []).map((p) => p.method))].join(' + ') || 'NONE';
    const net = roundMoney(Math.max(0, (s.amountPaid || 0) - (s.refundedAmount || 0)));
    const itemsQty = (s.items || []).reduce((sum, i) => sum + (i.quantity || 0), 0);
    return [
      s.receiptNumber,
      new Date(s.createdAt).toISOString(),
      s.orderType,
      s.tableNumber || '',
      s.customerName || '',
      s.cashierName || '',
      itemsQty,
      s.subtotal,
      s.discount,
      s.serviceCharge,
      s.vat,
      s.total,
      s.amountPaid,
      s.refundedAmount,
      net,
      s.balance,
      methods,
      s.paymentStatus,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csv = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  const filename = `pos-sales-report-${formatDayKey(start)}-to-${formatDayKey(end)}.csv`;

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(csv);
});
