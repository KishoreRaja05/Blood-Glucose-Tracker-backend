const express = require('express');
const reportsController = require('../controllers/reports.controller');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/', reportsController.getReports);
router.get('/daily', reportsController.getDailyReport);
router.get('/month-to-date', reportsController.getMonthToDateReport);
router.get('/monthly', reportsController.getMonthlyReport);
router.get('/analytics', reportsController.getAnalytics);

module.exports = router;
