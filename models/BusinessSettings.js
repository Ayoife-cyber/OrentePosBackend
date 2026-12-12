const mongoose = require('mongoose');

// Single-business app: exactly one settings document, identified by key "main".
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'main', unique: true, immutable: true },
    setupCompleted: { type: Boolean, default: false },
    businessName: { type: String, trim: true, maxlength: 100, default: 'My Restaurant & Lounge' },
    logo: { type: String, default: '' },
    address: { type: String, trim: true, maxlength: 250, default: '' },
    phone: { type: String, trim: true, maxlength: 40, default: '' },
    whatsappNumber: { type: String, trim: true, maxlength: 30, default: '' },
    publicMenuEnabled: { type: Boolean, default: true },
    publicMenuTagline: { type: String, trim: true, maxlength: 160, default: '...Taste the sweetness, Share the delight' },
    socialLinks: {
      instagram: { type: String, trim: true, maxlength: 200, default: '' },
      tiktok: { type: String, trim: true, maxlength: 200, default: '' },
      facebook: { type: String, trim: true, maxlength: 200, default: '' },
      x: { type: String, trim: true, maxlength: 200, default: '' },
      snapchat: { type: String, trim: true, maxlength: 200, default: '' },
      website: { type: String, trim: true, maxlength: 200, default: '' },
    },
    email: { type: String, trim: true, lowercase: true, maxlength: 120, default: '' },
    currency: { type: String, trim: true, maxlength: 10, default: '₦' },
    vatPercentage: { type: Number, min: 0, max: 100, default: 7.5 },
    serviceChargePercentage: { type: Number, min: 0, max: 100, default: 0 },
    pricesIncludeVat: { type: Boolean, default: false },
    defaultDiscountPercentage: { type: Number, min: 0, max: 100, default: 0 },
    maxDiscountPercentage: { type: Number, min: 0, max: 100, default: 100 },
    defaultReceiptWidth: { type: String, enum: ['58mm', '80mm'], default: '80mm' },
    receiptHeader: { type: String, trim: true, maxlength: 300, default: '' },
    receiptFooter: { type: String, trim: true, maxlength: 300, default: 'Thank you for dining with us!' },
    thankYouMessage: { type: String, trim: true, maxlength: 200, default: 'Thank you for dining with us!' },
    showLogoOnReceipt: { type: Boolean, default: true },
    showCustomerDetailsOnReceipt: { type: Boolean, default: true },
    printerPreferences: {
      mode: { type: String, enum: ['browser', 'qz'], default: 'browser' },
      qzPrinterName: { type: String, trim: true, maxlength: 150, default: '' },
      autoPrintOnCheckout: { type: Boolean, default: false },
    },
    themePreferences: {
      defaultMode: { type: String, enum: ['light', 'dark'], default: 'light' },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BusinessSettings', settingsSchema);
