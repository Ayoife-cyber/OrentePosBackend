const router = require('express').Router();
const ctrl = require('../controllers/publicController');

// Public read-only customer menu (no authentication required)
router.get('/menu', ctrl.getMenu);

module.exports = router;
