const router = require('express').Router();
const ctrl = require('../controllers/auditController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect, authorize('ADMIN'));

router.get('/', ctrl.list);

module.exports = router;
