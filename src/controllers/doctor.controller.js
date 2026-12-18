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

async function listReadings(req, res, next) {
  try {
    const result = await doctorService.listAssignedReadings(
      req.user.id,
      req.query
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

async function getAnalytics(req, res, next) {
  try {
    const analytics = await doctorService.getAssignedAnalytics(
      req.user.id,
      req.query
    );
    res.status(200).json(analytics);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listPatients,
  getPatientReports,
  listReadings,
  getAnalytics,
};
