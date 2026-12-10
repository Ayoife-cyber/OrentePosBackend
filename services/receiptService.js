const Counter = require('../models/Counter');

/**
 * Generates an atomic, unique yearly receipt number: e.g. POS-2026-000001
 */
async function generateReceiptNumber(date = new Date()) {
  const year = date.getFullYear();
  const key = `receipt-${year}`;
  const doc = await Counter.findByIdAndUpdate(
    key,
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  const padded = String(doc.seq).padStart(6, '0');
  return `POS-${year}-${padded}`;
}

module.exports = { generateReceiptNumber };
