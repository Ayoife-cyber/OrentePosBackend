const mongoose = require('mongoose');
const Sale = require('../models/Sale');
const Product = require('../models/Product');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { logAudit } = require('../services/auditService');
const { generateReceiptNumber } = require('../services/receiptService');
const { getSettingsDoc, formatSettings } = require('../services/settingsService');
const {
  roundMoney,
  calculateOrderTotals,
  buildPaymentRecords,
  computePaymentSummary,
} = require('../utils/money');
const { watStartOfDay, watEndOfDay } = require('../utils/time');

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// POST /api/sales
exports.create = asyncHandler(async (req, res) => {
  const {
    orderType,
    tableNumber = '',
    customerName = '',
    customerPhone = '',
    items: requestedItems = [],
    discountType = 'NONE',
    discountValue = 0,
    payments: rawPayments = [],
    notes = '',
  } = req.body;

  if (orderType === 'DINE_IN' && !String(tableNumber).trim()) {
    throw new ApiError(400, 'Please enter a table number for dine-in orders.');
  }

  // Load authoritative products from database
  const uniqueIds = [...new Set(requestedItems.map((i) => String(i.productId)))];
  const dbProducts = await Product.find({ _id: { $in: uniqueIds } })
    .populate('category', 'name isActive')
    .lean();

  const productMap = new Map(dbProducts.map((p) => [String(p._id), p]));

  const snapshotItems = requestedItems.map((reqItem) => {
    const prod = productMap.get(String(reqItem.productId));
    if (!prod) {
      throw new ApiError(400, 'One or more selected products no longer exist.');
    }
    if (!prod.isAvailable) {
      throw new ApiError(400, `"${prod.name}" is currently unavailable.`);
    }
    const qty = Math.floor(Number(reqItem.quantity));
    if (!Number.isFinite(qty) || qty < 1 || qty > 999) {
      throw new ApiError(400, `Invalid quantity for "${prod.name}".`);
    }

    let unitPrice = roundMoney(prod.price);
    let priceOverridden = false;

    // Only products explicitly enabled by an Admin for variable pricing accept a cashier custom price.
    if (prod.allowPriceOverride) {
      if (reqItem.customPrice !== undefined && reqItem.customPrice !== null && reqItem.customPrice !== '') {
        const custom = roundMoney(Number(reqItem.customPrice));
        if (!Number.isFinite(custom) || custom <= 0 || custom > 100000000) {
          throw new ApiError(400, `Enter a valid custom price for "${prod.name}".`);
        }
        unitPrice = custom;
        priceOverridden = custom !== roundMoney(prod.price) || prod.price === 0;
      }
      if (unitPrice <= 0) {
        throw new ApiError(400, `Please enter a price for "${prod.name}".`);
      }
    }

    return {
      productId: prod._id,
      productName: prod.name,
      categoryName: prod.category?.name || '',
      unitPrice,
      priceOverridden,
      quantity: qty,
      total: roundMoney(unitPrice * qty),
      notes: String(reqItem.notes || '').trim().slice(0, 200),
    };
  });

  const settings = await getSettingsDoc();
  const totals = calculateOrderTotals({
    items: snapshotItems,
    discountType,
    discountValue,
    settings,
  });

  const paymentRecords = buildPaymentRecords({
    rawPayments,
    remainingDue: totals.total,
    user: req.user,
  });

  const summary = computePaymentSummary({
    total: totals.total,
    payments: paymentRecords,
    refunds: [],
  });

  const receiptNumber = await generateReceiptNumber();

  const sale = await Sale.create({
    receiptNumber,
    orderType,
    tableNumber: orderType === 'DINE_IN' ? String(tableNumber).trim() : '',
    customerName: String(customerName).trim(),
    customerPhone: orderType === 'TAKEAWAY' ? String(customerPhone).trim() : String(customerPhone).trim(),
    items: snapshotItems,
    ...totals,
    payments: paymentRecords,
    refunds: [],
    ...summary,
    notes: String(notes).trim(),
    cashier: req.user._id,
    cashierName: req.user.fullName,
  });

  const overriddenItems = snapshotItems.filter((i) => i.priceOverridden);
  const overrideNote = overriddenItems.length
    ? ` | Custom price: ${overriddenItems.map((i) => `${i.productName} @ ${settings.currency}${i.unitPrice.toFixed(2)}`).join(', ')}`
    : '';

  await logAudit({
    user: req.user,
    action: 'SALE_CREATED',
    description: `Created ${orderType} sale ${sale.receiptNumber} (${settings.currency}${sale.total.toFixed(2)}, status: ${sale.paymentStatus})${overrideNote}.`,
    relatedTransaction: sale._id,
    req,
  });

  sendSuccess(res, {
    status: 201,
    message: `Order ${sale.receiptNumber} recorded.`,
    data: { sale, business: formatSettings(settings) },
  });
});

// GET /api/sales
exports.list = asyncHandler(async (req, res) => {
  const {
    search,
    from,
    to,
    paymentMethod,
    paymentStatus,
    orderType,
    cashier,
    page = 1,
    limit = 20,
  } = req.query;

  const filter = {};

  if (search && search.trim()) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [{ receiptNumber: rx }, { customerName: rx }, { tableNumber: rx }];
  }

  if (from || to) {
    filter.createdAt = {};
    if (from) {
      const d = /^\d{4}-\d{2}-\d{2}$/.test(String(from).trim()) ? watStartOfDay(from) : new Date(from);
      if (!Number.isNaN(d.getTime())) filter.createdAt.$gte = d;
    }
    if (to) {
      const d = /^\d{4}-\d{2}-\d{2}$/.test(String(to).trim()) ? watEndOfDay(to) : new Date(to);
      if (!Number.isNaN(d.getTime())) filter.createdAt.$lte = d;
    }
    if (!Object.keys(filter.createdAt).length) delete filter.createdAt;
  }

  if (paymentMethod) filter['payments.method'] = paymentMethod;
  if (paymentStatus) filter.paymentStatus = paymentStatus;
  if (orderType) filter.orderType = orderType;

  // Cashiers can see their own sales or filter within permitted history; admins can filter any cashier
  if (req.user.role === 'CASHIER') {
    filter.cashier = req.user._id;
  } else if (cashier && mongoose.Types.ObjectId.isValid(cashier)) {
    filter.cashier = cashier;
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

  const [sales, totalCount] = await Promise.all([
    Sale.find(filter)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    Sale.countDocuments(filter),
  ]);

  sendSuccess(res, {
    data: {
      sales,
      pagination: {
        page: pageNum,
        limit: pageSize,
        total: totalCount,
        pages: Math.max(1, Math.ceil(totalCount / pageSize)),
      },
    },
  });
});

// GET /api/sales/:id
exports.getOne = asyncHandler(async (req, res) => {
  const sale = await Sale.findById(req.params.id).lean();
  if (!sale) throw new ApiError(404, 'Sale not found.');
  if (req.user.role === 'CASHIER' && String(sale.cashier) !== String(req.user._id)) {
    throw new ApiError(403, 'You do not have permission to view this transaction.');
  }
  sendSuccess(res, { data: { sale } });
});

// GET /api/sales/:id/receipt
exports.getReceipt = asyncHandler(async (req, res) => {
  const [sale, settings] = await Promise.all([
    Sale.findById(req.params.id).lean(),
    getSettingsDoc(),
  ]);
  if (!sale) throw new ApiError(404, 'Sale not found.');
  if (req.user.role === 'CASHIER' && String(sale.cashier) !== String(req.user._id)) {
    throw new ApiError(403, 'You do not have permission to view this receipt.');
  }

  sendSuccess(res, {
    data: {
      sale,
      business: formatSettings(settings),
    },
  });
});

// POST /api/sales/:id/payments  (transaction-safe optimistic concurrency update)
exports.addPayment = asyncHandler(async (req, res) => {
  const sale = await Sale.findById(req.params.id);
  if (!sale) throw new ApiError(404, 'Sale not found.');
  if (req.user.role === 'CASHIER' && String(sale.cashier) !== String(req.user._id)) {
    throw new ApiError(403, 'You do not have permission to modify this transaction.');
  }

  if (sale.paymentStatus === 'REFUNDED' || sale.paymentStatus === 'PARTIALLY_REFUNDED') {
    throw new ApiError(400, 'Cannot add payments to a refunded transaction.');
  }
  if (sale.balance <= 0) {
    throw new ApiError(400, 'This order is already fully paid.');
  }

  // Accept either { payments: [...] } or single { method, amount, reference }
  const rawPayments = Array.isArray(req.body.payments)
    ? req.body.payments
    : [{ method: req.body.method, amount: req.body.amount, reference: req.body.reference }];

  const newRecords = buildPaymentRecords({
    rawPayments,
    remainingDue: sale.balance,
    user: req.user,
  });

  const combinedPayments = [...sale.payments.map((p) => p.toObject()), ...newRecords];
  const summary = computePaymentSummary({
    total: sale.total,
    payments: combinedPayments,
    refunds: sale.refunds,
  });

  // Optimistic lock on current amountPaid & payment count to prevent double-charging races
  const updated = await Sale.findOneAndUpdate(
    {
      _id: sale._id,
      amountPaid: sale.amountPaid,
      refundedAmount: sale.refundedAmount,
    },
    {
      $push: { payments: { $each: newRecords } },
      $set: summary,
    },
    { new: true, runValidators: true }
  );

  if (!updated) {
    throw new ApiError(409, 'This sale was updated by another request. Please refresh and try again.');
  }

  const addedTotal = roundMoney(newRecords.reduce((s, p) => s + p.amount, 0));
  await logAudit({
    user: req.user,
    action: 'PAYMENT_RECORDED',
    description: `Recorded payment of ${addedTotal.toFixed(2)} on ${updated.receiptNumber} (new status: ${updated.paymentStatus}).`,
    relatedTransaction: updated._id,
    req,
  });

  sendSuccess(res, {
    message: 'Payment recorded.',
    data: { sale: updated },
  });
});

// POST /api/sales/:id/refunds  (ADMIN ONLY, auditable & transaction-safe)
exports.addRefund = asyncHandler(async (req, res) => {
  const { amount, method, reason, reference = '' } = req.body;
  const refundAmt = roundMoney(Number(amount));

  const sale = await Sale.findById(req.params.id);
  if (!sale) throw new ApiError(404, 'Sale not found.');

  const refundable = roundMoney(sale.amountPaid - sale.refundedAmount);
  if (refundable <= 0) {
    throw new ApiError(400, 'There is no paid balance available to refund on this transaction.');
  }
  if (!Number.isFinite(refundAmt) || refundAmt <= 0) {
    throw new ApiError(400, 'Refund amount must be greater than zero.');
  }
  if (refundAmt > refundable) {
    throw new ApiError(400, `Refund amount (${refundAmt}) exceeds refundable amount (${refundable}).`);
  }

  const refundRecord = {
    amount: refundAmt,
    method,
    reason: String(reason).trim(),
    reference: String(reference || '').trim().slice(0, 100),
    authorizedBy: req.user._id,
    authorizedByName: req.user.fullName,
    createdAt: new Date(),
  };

  const nextRefunds = [...sale.refunds.map((r) => r.toObject()), refundRecord];
  const summary = computePaymentSummary({
    total: sale.total,
    payments: sale.payments,
    refunds: nextRefunds,
  });

  const updated = await Sale.findOneAndUpdate(
    {
      _id: sale._id,
      amountPaid: sale.amountPaid,
      refundedAmount: sale.refundedAmount,
    },
    {
      $push: { refunds: refundRecord },
      $set: summary,
    },
    { new: true, runValidators: true }
  );

  if (!updated) {
    throw new ApiError(409, 'This sale was updated concurrently. Please refresh and try again.');
  }

  await logAudit({
    user: req.user,
    action: 'REFUND_AUTHORIZED',
    description: `Authorized ${method} refund of ${refundAmt.toFixed(2)} on ${updated.receiptNumber}. Reason: ${refundRecord.reason}`,
    relatedTransaction: updated._id,
    req,
  });

  sendSuccess(res, {
    message: 'Refund recorded.',
    data: { sale: updated },
  });
});
