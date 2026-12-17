const express = require('express');
const reportsController = require('../controllers/reports.controller');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/', reportsController.getAnalytics);

module.exports = router;
