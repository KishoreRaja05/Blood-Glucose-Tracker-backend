const doctorService = require('../services/doctor.service');

async function listPatients(req, res, next) {
  try {
    const patients = await doctorService.listPatients(req.user.id);
    res.status(200).json({ patients });
  } catch (err) {
    next(err);
  }
}

async function getPatientReports(req, res, next) {
  try {
    const reports = await doctorService.getPatientReport(
      req.user.id,
      req.params.id,
      req.query.date
    );
    res.status(200).json(reports);
  } catch (err) {
    next(err);
  }
}

module.exports = { listPatients, getPatientReports };
