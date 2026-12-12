const BusinessSettings = require('../models/BusinessSettings');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { logAudit } = require('../services/auditService');
const { getSettingsDoc, formatSettings } = require('../services/settingsService');
const { isValidImageValue } = require('../utils/money');

// GET /api/settings
exports.get = asyncHandler(async (_req, res) => {
  const doc = await getSettingsDoc();
  sendSuccess(res, { data: { settings: formatSettings(doc) } });
});

// PUT /api/settings (ADMIN)
exports.update = asyncHandler(async (req, res) => {
  const allowedFields = [
    'businessName',
    'logo',
    'address',
    'phone',
    'whatsappNumber',
    'publicMenuEnabled',
    'publicMenuTagline',
    'socialLinks',
    'email',
    'currency',
    'vatPercentage',
    'serviceChargePercentage',
    'pricesIncludeVat',
    'defaultDiscountPercentage',
    'maxDiscountPercentage',
    'defaultReceiptWidth',
    'receiptHeader',
    'receiptFooter',
    'thankYouMessage',
    'showLogoOnReceipt',
    'showCustomerDetailsOnReceipt',
    'printerPreferences',
    'themePreferences',
  ];

  const update = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      update[field] = req.body[field];
    }
  }

  if (update.logo !== undefined && !isValidImageValue(update.logo)) {
    throw new ApiError(400, 'Business logo must be a valid HTTP(S) URL or uploaded image under 1.8 MB.');
  }

  if (update.defaultDiscountPercentage !== undefined && update.maxDiscountPercentage !== undefined) {
    if (Number(update.defaultDiscountPercentage) > Number(update.maxDiscountPercentage)) {
      throw new ApiError(400, 'Default discount cannot exceed maximum discount.');
    }
  }

  const doc = await BusinessSettings.findOneAndUpdate(
    { key: 'main' },
    { $set: update },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  ).lean();

  await logAudit({
    user: req.user,
    action: 'SETTINGS_UPDATED',
    description: `Updated business settings (${Object.keys(update).join(', ')}).`,
    req,
  });

  sendSuccess(res, { message: 'Settings saved.', data: { settings: formatSettings(doc) } });
});
