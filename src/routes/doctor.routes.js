const express = require('express');
const doctorController = require('../controllers/doctor.controller');
const { requireAuth, requireDoctor } = require('../middleware/auth');

const router = express.Router();

// Doctor-only and strictly read-only: no POST/PUT/DELETE routes are registered.
router.use(requireAuth, requireDoctor);

router.get('/patients', doctorController.listPatients);
router.get('/readings', doctorController.listReadings);
router.get('/analytics', doctorController.getAnalytics);
router.get('/patients/:id/reports', doctorController.getPatientReports);

module.exports = router;
