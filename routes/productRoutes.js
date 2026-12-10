const router = require('express').Router();
const { body, param } = require('express-validator');
const ctrl = require('../controllers/productController');
const validate = require('../middleware/validate');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);

router.get('/', ctrl.list);

router.get('/:id', [param('id').isMongoId().withMessage('Invalid product ID.')], validate, ctrl.getOne);

router.post(
  '/',
  authorize('ADMIN'),
  [
    body('name').isString().trim().isLength({ min: 2, max: 100 }).withMessage('Product name must be 2-100 characters.'),
    body('description').optional().isString().trim().isLength({ max: 400 }).withMessage('Description max 400 characters.'),
    body('category').isMongoId().withMessage('Select a valid category.'),
    body('price').isFloat({ min: 0, max: 100000000 }).withMessage('Price must be 0 or greater.'),
    body('image').optional().isString().withMessage('Invalid image format.'),
    body('allowPriceOverride').optional().isBoolean().withMessage('allowPriceOverride must be true or false.'),
    body('isAvailable').optional().isBoolean().withMessage('Availability must be true or false.'),
  ],
  validate,
  ctrl.create
);

router.put(
  '/:id',
  authorize('ADMIN'),
  [
    param('id').isMongoId().withMessage('Invalid product ID.'),
    body('name').optional().isString().trim().isLength({ min: 2, max: 100 }).withMessage('Product name must be 2-100 characters.'),
    body('description').optional().isString().trim().isLength({ max: 400 }).withMessage('Description max 400 characters.'),
    body('category').optional().isMongoId().withMessage('Select a valid category.'),
    body('price').optional().isFloat({ min: 0, max: 100000000 }).withMessage('Price must be 0 or greater.'),
    body('image').optional().isString().withMessage('Invalid image format.'),
    body('allowPriceOverride').optional().isBoolean().withMessage('allowPriceOverride must be true or false.'),
    body('isAvailable').optional().isBoolean().withMessage('Availability must be true or false.'),
  ],
  validate,
  ctrl.update
);

router.delete(
  '/:id',
  authorize('ADMIN'),
  [param('id').isMongoId().withMessage('Invalid product ID.')],
  validate,
  ctrl.remove
);

module.exports = router;
