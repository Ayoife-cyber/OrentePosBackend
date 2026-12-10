const router = require('express').Router();
const { body, param } = require('express-validator');
const ctrl = require('../controllers/staffController');
const validate = require('../middleware/validate');
const { protect, authorize } = require('../middleware/auth');
const { ROLES } = require('../models/User');

router.use(protect, authorize('ADMIN'));

const passwordRules = (optional = false) => {
  let chain = body('password');
  if (optional) chain = chain.optional({ values: 'falsy' });
  return chain
    .isString().withMessage('Password is required.')
    .isLength({ min: 8, max: 100 }).withMessage('Password must be 8-100 characters.')
    .matches(/[A-Za-z]/).withMessage('Password must include a letter.')
    .matches(/\d/).withMessage('Password must include a number.');
};

router.get('/', ctrl.list);

router.post(
  '/',
  [
    body('fullName').isString().trim().isLength({ min: 2, max: 80 }).withMessage('Full name must be 2-80 characters.'),
    body('username')
      .isString().trim().toLowerCase()
      .matches(/^[a-z0-9._-]{3,30}$/).withMessage('Username must be 3-30 characters: letters, numbers, dot, dash or underscore.'),
    body('email').isString().trim().toLowerCase().isEmail().withMessage('Enter a valid email address.').isLength({ max: 120 }),
    body('role').optional().isIn(ROLES).withMessage('Role must be ADMIN or CASHIER.'),
    passwordRules(false),
  ],
  validate,
  ctrl.create
);

router.put(
  '/:id',
  [
    param('id').isMongoId().withMessage('Invalid staff ID.'),
    body('fullName').optional().isString().trim().isLength({ min: 2, max: 80 }).withMessage('Full name must be 2-80 characters.'),
    body('username')
      .optional().isString().trim().toLowerCase()
      .matches(/^[a-z0-9._-]{3,30}$/).withMessage('Username must be 3-30 characters: letters, numbers, dot, dash or underscore.'),
    body('email').optional().isString().trim().toLowerCase().isEmail().withMessage('Enter a valid email address.').isLength({ max: 120 }),
    body('role').optional().isIn(ROLES).withMessage('Role must be ADMIN or CASHIER.'),
    body('isActive').optional().isBoolean().withMessage('isActive must be true or false.'),
    passwordRules(true),
  ],
  validate,
  ctrl.update
);

router.delete('/:id', [param('id').isMongoId().withMessage('Invalid staff ID.')], validate, ctrl.remove);

router.get('/:id/activity', [param('id').isMongoId().withMessage('Invalid staff ID.')], validate, ctrl.activity);

module.exports = router;
