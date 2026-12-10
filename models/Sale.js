const mongoose = require('mongoose');

const ORDER_TYPES = ['DINE_IN', 'TAKEAWAY'];
const PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'CARD'];
const PAYMENT_STATUSES = ['PENDING', 'PARTIALLY_PAID', 'PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'];
const DISCOUNT_TYPES = ['NONE', 'AMOUNT', 'PERCENT'];

const saleItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true },
    categoryName: { type: String, trim: true, default: '' },
    unitPrice: { type: Number, required: true, min: 0 },
    priceOverridden: { type: Boolean, default: false },
    quantity: { type: Number, required: true, min: 1 },
    total: { type: Number, required: true, min: 0 },
    notes: { type: String, trim: true, maxlength: 200, default: '' },
  },
  { _id: false }
);

const paymentRecordSchema = new mongoose.Schema({
  method: { type: String, enum: PAYMENT_METHODS, required: true },
  amount: { type: Number, required: true, min: 0.01 }, // amount applied to the bill
  tenderedAmount: { type: Number, required: true, min: 0.01 }, // actual cash/payment received
  changeGiven: { type: Number, default: 0, min: 0 },
  reference: { type: String, trim: true, maxlength: 100, default: '' },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  recordedByName: { type: String, required: true, trim: true },
  createdAt: { type: Date, default: Date.now },
});

const refundRecordSchema = new mongoose.Schema({
  amount: { type: Number, required: true, min: 0.01 },
  method: { type: String, enum: PAYMENT_METHODS, required: true },
  reason: { type: String, required: true, trim: true, maxlength: 300 },
  reference: { type: String, trim: true, maxlength: 100, default: '' },
  authorizedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  authorizedByName: { type: String, required: true, trim: true },
  createdAt: { type: Date, default: Date.now },
});

const saleSchema = new mongoose.Schema(
  {
    receiptNumber: { type: String, required: true, unique: true, index: true },
    orderType: { type: String, enum: ORDER_TYPES, required: true, index: true },
    tableNumber: { type: String, trim: true, maxlength: 30, default: '' },
    customerName: { type: String, trim: true, maxlength: 100, default: '' },
    customerPhone: { type: String, trim: true, maxlength: 30, default: '' },
    items: {
      type: [saleItemSchema],
      validate: [(v) => Array.isArray(v) && v.length > 0, 'Order must contain at least one item.'],
    },
    subtotal: { type: Number, required: true, min: 0 },
    discountType: { type: String, enum: DISCOUNT_TYPES, default: 'NONE' },
    discountValue: { type: Number, default: 0, min: 0 },
    discount: { type: Number, required: true, min: 0, default: 0 },
    serviceChargeRate: { type: Number, default: 0, min: 0, max: 100 },
    serviceCharge: { type: Number, required: true, min: 0, default: 0 },
    vatRate: { type: Number, default: 0, min: 0, max: 100 },
    pricesIncludeVat: { type: Boolean, default: false },
    vat: { type: Number, required: true, min: 0, default: 0 },
    total: { type: Number, required: true, min: 0 },
    payments: { type: [paymentRecordSchema], default: [] },
    refunds: { type: [refundRecordSchema], default: [] },
    amountPaid: { type: Number, required: true, min: 0, default: 0 },
    totalTendered: { type: Number, required: true, min: 0, default: 0 },
    changeReturned: { type: Number, required: true, min: 0, default: 0 },
    refundedAmount: { type: Number, required: true, min: 0, default: 0 },
    balance: { type: Number, required: true, min: 0, default: 0 },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, required: true, default: 'PENDING', index: true },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    cashier: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    cashierName: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

saleSchema.index({ createdAt: -1 });
saleSchema.index({ paymentStatus: 1, createdAt: -1 });
saleSchema.index({ orderType: 1, createdAt: -1 });
saleSchema.index({ cashier: 1, createdAt: -1 });
saleSchema.index({ 'payments.method': 1, createdAt: -1 });
saleSchema.index({ customerName: 1 });

saleSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('Sale', saleSchema);
module.exports.ORDER_TYPES = ORDER_TYPES;
module.exports.PAYMENT_METHODS = PAYMENT_METHODS;
module.exports.PAYMENT_STATUSES = PAYMENT_STATUSES;
module.exports.DISCOUNT_TYPES = DISCOUNT_TYPES;
