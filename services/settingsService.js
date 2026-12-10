const BusinessSettings = require('../models/BusinessSettings');

async function getSettingsDoc() {
  let doc = await BusinessSettings.findOne({ key: 'main' }).lean();
  if (!doc) {
    doc = (await BusinessSettings.create({ key: 'main' })).toObject();
  }
  return doc;
}

function formatSettings(s) {
  return {
    businessName: s?.businessName || 'Restaurant POS',
    logo: s?.logo || '',
    address: s?.address || '',
    phone: s?.phone || '',
    email: s?.email || '',
    currency: s?.currency || '₦',
    vatPercentage: Number(s?.vatPercentage ?? 7.5),
    serviceChargePercentage: Number(s?.serviceChargePercentage ?? 0),
    pricesIncludeVat: Boolean(s?.pricesIncludeVat),
    defaultDiscountPercentage: Number(s?.defaultDiscountPercentage ?? 0),
    maxDiscountPercentage: Number(s?.maxDiscountPercentage ?? 100),
    defaultReceiptWidth: s?.defaultReceiptWidth || '80mm',
    receiptHeader: s?.receiptHeader || '',
    receiptFooter: s?.receiptFooter ?? 'Thank you for dining with us!',
    thankYouMessage: s?.thankYouMessage ?? s?.receiptFooter ?? 'Thank you for dining with us!',
    showLogoOnReceipt: s?.showLogoOnReceipt !== false,
    showCustomerDetailsOnReceipt: s?.showCustomerDetailsOnReceipt !== false,
    printerPreferences: {
      mode: s?.printerPreferences?.mode || 'browser',
      qzPrinterName: s?.printerPreferences?.qzPrinterName || '',
      autoPrintOnCheckout: Boolean(s?.printerPreferences?.autoPrintOnCheckout),
    },
    themePreferences: {
      defaultMode: s?.themePreferences?.defaultMode || 'light',
    },
  };
}

module.exports = { getSettingsDoc, formatSettings };
