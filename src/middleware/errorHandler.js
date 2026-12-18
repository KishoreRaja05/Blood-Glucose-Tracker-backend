function errorHandler(err, _req, res, _next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }

  const status = err.status || 500;
  if (status >= 500) {
    console.error(err);
    return res.status(status).json({ error: 'Internal server error.' });
  }

  return res.status(status).json({ error: err.message || 'Request failed.' });
}

module.exports = errorHandler;
