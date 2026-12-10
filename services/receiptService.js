const Counter = require('../models/Counter');
const { getWatYear } = require('../utils/time');

/**
 * Generates an atomic, unique yearly receipt number in Nigerian Time (WAT): e.g. POS-2026-000001
 */
async function generateReceiptNumber(date = new Date()) {
  const year = getWatYear(date);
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
