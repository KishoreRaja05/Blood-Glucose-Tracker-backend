/**
 * Creates an Error object annotated with an HTTP status code.
 */
function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

module.exports = { createHttpError };
