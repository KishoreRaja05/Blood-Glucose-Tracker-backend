const express = require('express');
const readingsController = require('../controllers/readings.controller');
const { requireAuth, requirePatient } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/', readingsController.listReadings);
router.post('/', requirePatient, readingsController.createReading);
router.put('/:id', requirePatient, readingsController.updateReading);
router.delete('/:id', requirePatient, readingsController.deleteReading);

module.exports = router;
