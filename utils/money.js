const ApiError = require('./ApiError');

function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Computes authoritative financial totals from validated DB items and BusinessSettings.
 */
function calculateOrderTotals({ items, discountType = 'NONE', discountValue = 0, settings }) {
  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.total, 0));

  const maxDiscountPct = Number.isFinite(settings?.maxDiscountPercentage) ? settings.maxDiscountPercentage : 100;
  let normalizedType = discountType || 'NONE';
  let normalizedValue = roundMoney(Math.max(0, Number(discountValue) || 0));
  let discount = 0;

  if (normalizedType === 'PERCENT') {
    if (normalizedValue > maxDiscountPct) {
      throw new ApiError(400, `Discount percentage cannot exceed ${maxDiscountPct}%.`);
    }
    discount = roundMoney(subtotal * (normalizedValue / 100));
  } else if (normalizedType === 'AMOUNT') {
    if (normalizedValue > subtotal) {
      throw new ApiError(400, 'Discount amount cannot exceed the order subtotal.');
    }
    const maxAmount = roundMoney(subtotal * (maxDiscountPct / 100));
    if (normalizedValue > maxAmount) {
      throw new ApiError(400, `Discount cannot exceed ${maxDiscountPct}% of subtotal.`);
    }
    discount = normalizedValue;
  } else {
    normalizedType = 'NONE';
    normalizedValue = 0;
    discount = 0;
  }

  const discountedSubtotal = roundMoney(Math.max(0, subtotal - discount));
  const serviceChargeRate = Number(settings?.serviceChargePercentage) || 0;
  const vatRate = Number(settings?.vatPercentage) || 0;
  const pricesIncludeVat = Boolean(settings?.pricesIncludeVat);

  const serviceCharge = roundMoney(discountedSubtotal * (serviceChargeRate / 100));
  let vat = 0;
  let total = 0;

  if (pricesIncludeVat) {
    vat = vatRate > 0 ? roundMoney(discountedSubtotal - discountedSubtotal / (1 + vatRate / 100)) : 0;
    total = roundMoney(discountedSubtotal + serviceCharge);
  } else {
    vat = roundMoney(discountedSubtotal * (vatRate / 100));
    total = roundMoney(discountedSubtotal + serviceCharge + vat);
  }

  return {
    subtotal,
    discountType: normalizedType,
    discountValue: normalizedValue,
    discount,
    serviceChargeRate,
    serviceCharge,
    vatRate,
    pricesIncludeVat,
    vat,
    total,
  };
}

/**
 * Validates and transforms incoming payment inputs against remaining balance.
 * Non-cash payments cannot exceed remaining due; cash payments may exceed and yield change.
 */
function buildPaymentRecords({ rawPayments = [], remainingDue, user }) {
  let due = roundMoney(Math.max(0, remainingDue));
  const records = [];

  for (const p of rawPayments) {
    const method = p.method;
    const tendered = roundMoney(Number(p.amount));
    if (!Number.isFinite(tendered) || tendered <= 0) {
      throw new ApiError(400, 'Each payment amount must be greater than zero.');
    }
    if (due <= 0) {
      throw new ApiError(400, 'This order is already fully paid.');
    }
    if (method !== 'CASH' && tendered > due) {
      throw new ApiError(
        400,
        `${method === 'BANK_TRANSFER' ? 'Bank transfer' : 'Card'} payment (${tendered}) cannot exceed the remaining balance (${due}).`
      );
    }

    const applied = method === 'CASH' ? roundMoney(Math.min(tendered, due)) : tendered;
    const changeGiven = method === 'CASH' ? roundMoney(Math.max(0, tendered - applied)) : 0;
    due = roundMoney(Math.max(0, due - applied));

    records.push({
      method,
      amount: applied,
      tenderedAmount: tendered,
      changeGiven,
      reference: (p.reference || '').trim().slice(0, 100),
      recordedBy: user._id,
      recordedByName: user.fullName,
      createdAt: new Date(),
    });
  }

  return records;
}

/**
 * Derives aggregate totals and authoritative paymentStatus from total, payments, and refunds.
 */
function computePaymentSummary({ total, payments = [], refunds = [] }) {
  const amountPaid = roundMoney(payments.reduce((sum, p) => sum + Number(p.amount || 0), 0));
  const totalTendered = roundMoney(payments.reduce((sum, p) => sum + Number(p.tenderedAmount || p.amount || 0), 0));
  const changeReturned = roundMoney(payments.reduce((sum, p) => sum + Number(p.changeGiven || 0), 0));
  const refundedAmount = roundMoney(refunds.reduce((sum, r) => sum + Number(r.amount || 0), 0));
  const balance = roundMoney(Math.max(0, total - amountPaid));

  let paymentStatus = 'PENDING';
  if (refundedAmount > 0) {
    paymentStatus = refundedAmount >= amountPaid && amountPaid > 0 ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
  } else if (total === 0 && payments.length === 0) {
    paymentStatus = 'PAID';
  } else if (amountPaid <= 0) {
    paymentStatus = 'PENDING';
  } else if (balance > 0) {
    paymentStatus = 'PARTIALLY_PAID';
  } else {
    paymentStatus = 'PAID';
  }

  return { amountPaid, totalTendered, changeReturned, refundedAmount, balance, paymentStatus };
}

function isValidImageValue(val) {
  if (!val) return true;
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (/^https?:\/\/.+/i.test(trimmed) && trimmed.length <= 1000) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed) && trimmed.length <= 2_500_000) {
    return true;
  }
  return false;
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Mitigate CSV formula injection
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

module.exports = {
  roundMoney,
  calculateOrderTotals,
  buildPaymentRecords,
  computePaymentSummary,
  isValidImageValue,
  escapeCsvCell,
};
