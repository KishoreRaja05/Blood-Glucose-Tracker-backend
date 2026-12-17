const reportsService = require('../services/reports.service');

async function getReports(req, res, next) {
  try {
    const reports = await reportsService.getReports(
      req.user.id,
      req.query.date
    );
    res.status(200).json(reports);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getReports,
};
