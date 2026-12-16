const express = require('express');
const readingsController = require('../controllers/readings.controller');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/', readingsController.listReadings);
router.post('/', readingsController.createReading);
router.put('/:id', readingsController.updateReading);
router.delete('/:id', readingsController.deleteReading);

module.exports = router;
