const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

// Provide safe test env before loading app
process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/restaurant_pos_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-at-least-32-characters-long';

const {
  roundMoney,
  calculateOrderTotals,
  buildPaymentRecords,
  computePaymentSummary,
  isValidImageValue,
  escapeCsvCell,
} = require('../utils/money');
const { signToken, verifyToken } = require('../utils/token');
const app = require('../app');

const MOCK_USER = { _id: '507f1f77bcf86cd799439011', fullName: 'Test Cashier' };

test('calculateOrderTotals: VAT exclusive + service charge + percent discount', () => {
  const items = [
    { total: 10000 },
    { total: 5000 },
  ];
  const res = calculateOrderTotals({
    items,
    discountType: 'PERCENT',
    discountValue: 10,
    settings: { vatPercentage: 7.5, serviceChargePercentage: 5, pricesIncludeVat: false, maxDiscountPercentage: 50 },
  });

  assert.equal(res.subtotal, 15000);
  assert.equal(res.discount, 1500);
  // discounted = 13500; service charge 5% = 675; VAT 7.5% = 1012.5; total = 15187.5
  assert.equal(res.serviceCharge, 675);
  assert.equal(res.vat, 1012.5);
  assert.equal(res.total, 15187.5);
});

test('calculateOrderTotals: VAT inclusive extracts VAT without double-adding', () => {
  const res = calculateOrderTotals({
    items: [{ total: 10750 }],
    discountType: 'NONE',
    discountValue: 0,
    settings: { vatPercentage: 7.5, serviceChargePercentage: 0, pricesIncludeVat: true },
  });

  assert.equal(res.subtotal, 10750);
  assert.equal(res.vat, 750);
  assert.equal(res.total, 10750);
});

test('calculateOrderTotals: rejects discount exceeding maxDiscountPercentage', () => {
  assert.throws(
    () =>
      calculateOrderTotals({
        items: [{ total: 5000 }],
        discountType: 'PERCENT',
        discountValue: 40,
        settings: { maxDiscountPercentage: 25 },
      }),
    /cannot exceed 25%/
  );
});

test('buildPaymentRecords & computePaymentSummary: split payment (Card + Cash with change)', () => {
  const records = buildPaymentRecords({
    rawPayments: [
      { method: 'CARD', amount: 6000, reference: 'POS-991' },
      { method: 'CASH', amount: 5000 },
    ],
    remainingDue: 10000,
    user: MOCK_USER,
  });

  assert.equal(records.length, 2);
  assert.equal(records[0].amount, 6000);
  assert.equal(records[0].changeGiven, 0);
  assert.equal(records[1].amount, 4000);
  assert.equal(records[1].tenderedAmount, 5000);
  assert.equal(records[1].changeGiven, 1000);

  const summary = computePaymentSummary({ total: 10000, payments: records, refunds: [] });
  assert.equal(summary.amountPaid, 10000);
  assert.equal(summary.totalTendered, 11000);
  assert.equal(summary.changeReturned, 1000);
  assert.equal(summary.balance, 0);
  assert.equal(summary.paymentStatus, 'PAID');
});

test('buildPaymentRecords: rejects non-cash overpayment', () => {
  assert.throws(
    () =>
      buildPaymentRecords({
        rawPayments: [{ method: 'BANK_TRANSFER', amount: 12000 }],
        remainingDue: 10000,
        user: MOCK_USER,
      }),
    /cannot exceed the remaining balance/
  );
});

test('computePaymentSummary: accurately distinguishes PENDING, PARTIALLY_PAID, PARTIALLY_REFUNDED, REFUNDED', () => {
  const pending = computePaymentSummary({ total: 8000, payments: [], refunds: [] });
  assert.equal(pending.paymentStatus, 'PENDING');
  assert.equal(pending.balance, 8000);

  const partial = computePaymentSummary({ total: 8000, payments: [{ amount: 3000, tenderedAmount: 3000, changeGiven: 0 }], refunds: [] });
  assert.equal(partial.paymentStatus, 'PARTIALLY_PAID');
  assert.equal(partial.balance, 5000);

  const partRef = computePaymentSummary({
    total: 8000,
    payments: [{ amount: 8000, tenderedAmount: 8000, changeGiven: 0 }],
    refunds: [{ amount: 2000 }],
  });
  assert.equal(partRef.paymentStatus, 'PARTIALLY_REFUNDED');
  assert.equal(partRef.refundedAmount, 2000);

  const fullRef = computePaymentSummary({
    total: 8000,
    payments: [{ amount: 8000, tenderedAmount: 8000, changeGiven: 0 }],
    refunds: [{ amount: 8000 }],
  });
  assert.equal(fullRef.paymentStatus, 'REFUNDED');
});

test('security helpers: image validation & CSV formula injection protection', () => {
  assert.equal(isValidImageValue('https://example.com/food.jpg'), true);
  assert.equal(isValidImageValue('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isValidImageValue('javascript:alert(1)'), false);
  assert.equal(isValidImageValue('data:image/svg+xml;base64,PHN2Zz4='), false);

  assert.equal(escapeCsvCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(escapeCsvCell('Grilled, Fish'), '"Grilled, Fish"');
  assert.equal(roundMoney(19.999), 20);
});

test('token sessions: cashier token binds single sessionId while admin omits sid for multi-device login', () => {
  const cashierToken = signToken({ _id: '507f1f77bcf86cd799439011', role: 'CASHIER' }, 'sess-abc-123');
  const cashierDecoded = verifyToken(cashierToken);
  assert.equal(cashierDecoded.role, 'CASHIER');
  assert.equal(cashierDecoded.sid, 'sess-abc-123');

  const adminToken = signToken({ _id: '507f1f77bcf86cd799439012', role: 'ADMIN' }, null);
  const adminDecoded = verifyToken(adminToken);
  assert.equal(adminDecoded.role, 'ADMIN');
  assert.equal(adminDecoded.sid, undefined);
});

test('HTTP security: health check, CSRF guard, and auth protection on API routes', async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Health check
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.success, true);

    // 2. CSRF guard blocks state-changing requests missing custom header
    const csrfRes = await fetch(`${base}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(csrfRes.status, 403);

    // 3. Protected routes reject unauthenticated requests with 401
    for (const path of ['/api/products', '/api/categories', '/api/sales', '/api/settings', '/api/staff', '/api/reports/dashboard', '/api/audit-logs']) {
      const r = await fetch(`${base}${path}`);
      assert.equal(r.status, 401, `Expected 401 on ${path}, got ${r.status}`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
