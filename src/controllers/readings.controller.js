const readingsService = require('../services/readings.service');

async function listReadings(req, res, next) {
  try {
    const result = await readingsService.listReadingsPaginated(req.user.id, {
      date: req.query.date,
      from: req.query.from,
      to: req.query.to,
      slot: req.query.slot,
      minValue: req.query.minValue,
      maxValue: req.query.maxValue,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

async function createReading(req, res, next) {
  try {
    const reading = await readingsService.createReading(req.user.id, req.body);
    res.status(201).json({ reading });
  } catch (err) {
    next(err);
  }
}

async function updateReading(req, res, next) {
  try {
    const reading = await readingsService.updateReading(
      req.user.id,
      req.params.id,
      req.body
    );
    res.status(200).json({ reading });
  } catch (err) {
    next(err);
  }
}

async function deleteReading(req, res, next) {
  try {
    const result = await readingsService.deleteReading(
      req.user.id,
      req.params.id
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listReadings,
  createReading,
  updateReading,
  deleteReading,
};
