const router = require('express').Router();
const { body, param } = require('express-validator');
const ctrl = require('../controllers/categoryController');
const validate = require('../middleware/validate');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);

router.get('/', ctrl.list);

router.post('/seed-defaults', authorize('ADMIN'), ctrl.seedDefaults);

router.post(
  '/',
  authorize('ADMIN'),
  [
    body('name').isString().trim().isLength({ min: 2, max: 60 }).withMessage('Category name must be 2-60 characters.'),
    body('description').optional().isString().trim().isLength({ max: 250 }).withMessage('Description max 250 characters.'),
    body('sortOrder').optional().isNumeric().withMessage('Sort order must be a number.'),
    body('isActive').optional().isBoolean().withMessage('isActive must be true or false.'),
  ],
  validate,
  ctrl.create
);

router.put(
  '/:id',
  authorize('ADMIN'),
  [
    param('id').isMongoId().withMessage('Invalid category ID.'),
    body('name').optional().isString().trim().isLength({ min: 2, max: 60 }).withMessage('Category name must be 2-60 characters.'),
    body('description').optional().isString().trim().isLength({ max: 250 }).withMessage('Description max 250 characters.'),
    body('sortOrder').optional().isNumeric().withMessage('Sort order must be a number.'),
    body('isActive').optional().isBoolean().withMessage('isActive must be true or false.'),
  ],
  validate,
  ctrl.update
);

router.delete(
  '/:id',
  authorize('ADMIN'),
  [param('id').isMongoId().withMessage('Invalid category ID.')],
  validate,
  ctrl.remove
);

module.exports = router;
