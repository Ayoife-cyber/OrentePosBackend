const router = require('express').Router();
const { body, param } = require('express-validator');
const ctrl = require('../controllers/saleController');
const validate = require('../middleware/validate');
const { protect, authorize } = require('../middleware/auth');
const { ORDER_TYPES, PAYMENT_METHODS, DISCOUNT_TYPES } = require('../models/Sale');

router.use(protect);

router.get('/', ctrl.list);

router.post(
  '/',
  [
    body('orderType').isIn(ORDER_TYPES).withMessage('Order type must be DINE_IN or TAKEAWAY.'),
    body('tableNumber').optional().isString().trim().isLength({ max: 30 }).withMessage('Table number max 30 characters.'),
    body('customerName').optional().isString().trim().isLength({ max: 100 }).withMessage('Customer name max 100 characters.'),
    body('customerPhone').optional().isString().trim().isLength({ max: 30 }).withMessage('Phone number max 30 characters.'),
    body('notes').optional().isString().trim().isLength({ max: 500 }).withMessage('Order notes max 500 characters.'),
    body('items').isArray({ min: 1, max: 200 }).withMessage('Order must include at least one product.'),
    body('items.*.productId').isMongoId().withMessage('Invalid product ID in cart.'),
    body('items.*.quantity').isInt({ min: 1, max: 999 }).withMessage('Item quantity must be between 1 and 999.'),
    body('items.*.customPrice')
      .optional({ values: 'null' })
      .isFloat({ gt: 0, max: 100000000 })
      .withMessage('Custom price must be greater than zero.'),
    body('items.*.notes').optional().isString().trim().isLength({ max: 200 }),
    body('discountType').optional().isIn(DISCOUNT_TYPES).withMessage('Invalid discount type.'),
    body('discountValue').optional().isFloat({ min: 0 }).withMessage('Discount value must be 0 or greater.'),
    body('payments').optional().isArray({ max: 10 }).withMessage('Too many split payment entries.'),
    body('payments.*.method').isIn(PAYMENT_METHODS).withMessage('Payment method must be CASH, BANK_TRANSFER, or CARD.'),
    body('payments.*.amount').isFloat({ gt: 0 }).withMessage('Payment amount must be greater than zero.'),
    body('payments.*.reference').optional().isString().trim().isLength({ max: 100 }),
  ],
  validate,
  ctrl.create
);

router.get('/:id', [param('id').isMongoId().withMessage('Invalid sale ID.')], validate, ctrl.getOne);

router.get('/:id/receipt', [param('id').isMongoId().withMessage('Invalid sale ID.')], validate, ctrl.getReceipt);

router.post(
  '/:id/payments',
  [
    param('id').isMongoId().withMessage('Invalid sale ID.'),
    body().custom((val) => {
      if (Array.isArray(val.payments) && val.payments.length > 0) return true;
      if (val.method && val.amount !== undefined) return true;
      throw new Error('Provide a payment method and amount.');
    }),
    body('method').optional().isIn(PAYMENT_METHODS).withMessage('Invalid payment method.'),
    body('amount').optional().isFloat({ gt: 0 }).withMessage('Payment amount must be greater than zero.'),
    body('reference').optional().isString().trim().isLength({ max: 100 }),
    body('payments').optional().isArray({ min: 1, max: 10 }),
    body('payments.*.method').optional().isIn(PAYMENT_METHODS).withMessage('Invalid payment method.'),
    body('payments.*.amount').optional().isFloat({ gt: 0 }).withMessage('Payment amount must be greater than zero.'),
    body('payments.*.reference').optional().isString().trim().isLength({ max: 100 }),
  ],
  validate,
  ctrl.addPayment
);

router.post(
  '/:id/refunds',
  authorize('ADMIN'),
  [
    param('id').isMongoId().withMessage('Invalid sale ID.'),
    body('amount').isFloat({ gt: 0 }).withMessage('Refund amount must be greater than zero.'),
    body('method').isIn(PAYMENT_METHODS).withMessage('Refund method must be CASH, BANK_TRANSFER, or CARD.'),
    body('reason').isString().trim().isLength({ min: 3, max: 300 }).withMessage('Provide a clear reason for this refund (3-300 chars).'),
    body('reference').optional().isString().trim().isLength({ max: 100 }),
  ],
  validate,
  ctrl.addRefund
);

module.exports = router;
