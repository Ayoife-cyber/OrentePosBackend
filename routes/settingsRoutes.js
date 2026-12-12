const router = require('express').Router();
const { body } = require('express-validator');
const ctrl = require('../controllers/settingsController');
const validate = require('../middleware/validate');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);

router.get('/', ctrl.get);

router.put(
  '/',
  authorize('ADMIN'),
  [
    body('businessName').optional().isString().trim().isLength({ min: 2, max: 100 }).withMessage('Business name must be 2-100 characters.'),
    body('logo').optional().isString(),
    body('address').optional().isString().trim().isLength({ max: 250 }),
    body('phone').optional().isString().trim().isLength({ max: 40 }),
    body('whatsappNumber').optional().isString().trim().isLength({ max: 30 }),
    body('publicMenuEnabled').optional().isBoolean(),
    body('publicMenuTagline').optional().isString().trim().isLength({ max: 160 }),
    body('socialLinks.instagram').optional().isString().trim().isLength({ max: 200 }),
    body('socialLinks.tiktok').optional().isString().trim().isLength({ max: 200 }),
    body('socialLinks.facebook').optional().isString().trim().isLength({ max: 200 }),
    body('socialLinks.x').optional().isString().trim().isLength({ max: 200 }),
    body('socialLinks.snapchat').optional().isString().trim().isLength({ max: 200 }),
    body('socialLinks.website').optional().isString().trim().isLength({ max: 200 }),
    body('email').optional({ values: 'falsy' }).isString().trim().toLowerCase().isEmail().withMessage('Enter a valid business email.'),
    body('currency').optional().isString().trim().isLength({ min: 1, max: 10 }),
    body('vatPercentage').optional().isFloat({ min: 0, max: 100 }).withMessage('VAT must be between 0 and 100%.'),
    body('serviceChargePercentage').optional().isFloat({ min: 0, max: 100 }).withMessage('Service charge must be between 0 and 100%.'),
    body('pricesIncludeVat').optional().isBoolean(),
    body('defaultDiscountPercentage').optional().isFloat({ min: 0, max: 100 }),
    body('maxDiscountPercentage').optional().isFloat({ min: 0, max: 100 }),
    body('defaultReceiptWidth').optional().isIn(['58mm', '80mm']).withMessage('Receipt width must be 58mm or 80mm.'),
    body('receiptHeader').optional().isString().trim().isLength({ max: 300 }),
    body('receiptFooter').optional().isString().trim().isLength({ max: 300 }),
    body('thankYouMessage').optional().isString().trim().isLength({ max: 200 }),
    body('showLogoOnReceipt').optional().isBoolean(),
    body('showCustomerDetailsOnReceipt').optional().isBoolean(),
    body('printerPreferences.mode').optional().isIn(['browser', 'qz']),
    body('printerPreferences.qzPrinterName').optional().isString().trim().isLength({ max: 150 }),
    body('printerPreferences.autoPrintOnCheckout').optional().isBoolean(),
    body('themePreferences.defaultMode').optional().isIn(['light', 'dark']),
  ],
  validate,
  ctrl.update
);

module.exports = router;
