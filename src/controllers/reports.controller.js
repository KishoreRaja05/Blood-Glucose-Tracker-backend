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

async function getDailyReport(req, res, next) {
  try {
    const report = await reportsService.getDailyReport(
      req.user.id,
      req.query.date
    );
    res.status(200).json(report);
  } catch (err) {
    next(err);
  }
}

async function getMonthToDateReport(req, res, next) {
  try {
    const report = await reportsService.getMonthToDateReport(
      req.user.id,
      req.query.date
    );
    res.status(200).json(report);
  } catch (err) {
    next(err);
  }
}

async function getMonthlyReport(req, res, next) {
  try {
    const report = await reportsService.getMonthlyReport(
      req.user.id,
      req.query.date
    );
    res.status(200).json(report);
  } catch (err) {
    next(err);
  }
}

async function getAnalytics(req, res, next) {
  try {
    const analytics = await reportsService.getAnalytics(
      req.user.id,
      req.query.date
    );
    res.status(200).json(analytics);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getReports,
  getDailyReport,
  getMonthToDateReport,
  getMonthlyReport,
  getAnalytics,
};
