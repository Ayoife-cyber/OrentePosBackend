const router = require('express').Router();
const ctrl = require('../controllers/reportController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);

// Dashboard stats available to authenticated staff (cashiers see their own sales; admins see all)
router.get('/dashboard', ctrl.dashboard);

// Detailed reports & CSV exports are Admin-only
router.get('/daily', authorize('ADMIN'), ctrl.daily);
router.get('/weekly', authorize('ADMIN'), ctrl.weekly);
router.get('/monthly', authorize('ADMIN'), ctrl.monthly);
router.get('/custom', authorize('ADMIN'), ctrl.custom);
router.get('/export', authorize('ADMIN'), ctrl.exportCsv);

module.exports = router;
