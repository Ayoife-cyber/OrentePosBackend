const router = require('express').Router();
const { body } = require('express-validator');
const ctrl = require('../controllers/authController');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiters');

const strongPassword = body('password')
  .isString().withMessage('Password is required.')
  .isLength({ min: 8, max: 100 }).withMessage('Password must be 8-100 characters.')
  .matches(/[A-Za-z]/).withMessage('Password must include a letter.')
  .matches(/\d/).withMessage('Password must include a number.');

router.get('/setup-status', ctrl.setupStatus);

router.post(
  '/setup',
  authLimiter,
  [
    body('businessName').isString().trim().isLength({ min: 2, max: 100 }).withMessage('Business name must be 2-100 characters.'),
    body('fullName').isString().trim().isLength({ min: 2, max: 80 }).withMessage('Full name must be 2-80 characters.'),
    body('username')
      .isString().trim().toLowerCase()
      .matches(/^[a-z0-9._-]{3,30}$/).withMessage('Username must be 3-30 characters: letters, numbers, dot, dash or underscore.'),
    body('email').isString().trim().toLowerCase().isEmail().withMessage('Enter a valid email address.').isLength({ max: 120 }),
    strongPassword,
    body('setupKey').optional({ values: 'falsy' }).isString().isLength({ max: 200 }),
  ],
  validate,
  ctrl.setup
);

router.post(
  '/login',
  authLimiter,
  [
    body('identifier').isString().withMessage('Enter your username or email.').trim().notEmpty().withMessage('Enter your username or email.').isLength({ max: 120 }),
    body('password').isString().withMessage('Enter your password.').notEmpty().withMessage('Enter your password.').isLength({ max: 200 }),
  ],
  validate,
  ctrl.login
);

router.post('/logout', ctrl.logout);
router.get('/me', protect, ctrl.me);

router.put(
  '/password',
  protect,
  authLimiter,
  [
    body('currentPassword').isString().notEmpty().withMessage('Enter your current password.').isLength({ max: 200 }),
    body('newPassword')
      .isString().withMessage('New password is required.')
      .isLength({ min: 8, max: 100 }).withMessage('New password must be 8-100 characters.')
      .matches(/[A-Za-z]/).withMessage('New password must include a letter.')
      .matches(/\d/).withMessage('New password must include a number.'),
  ],
  validate,
  ctrl.changePassword
);

module.exports = router;
