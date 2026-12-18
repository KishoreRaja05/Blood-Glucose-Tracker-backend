const errorHandler = require('../src/middleware/errorHandler');

function createResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('errorHandler', () => {
  let consoleError;

  beforeEach(() => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it('hides internal error details on 5xx responses', () => {
    const res = createResponse();
    const err = new Error('password authentication failed for user "sweety"');

    errorHandler(err, {}, res, () => {});

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error.' });
    expect(consoleError).toHaveBeenCalledWith(err);
  });

  it('keeps explicit 4xx messages for clients', () => {
    const res = createResponse();
    const err = new Error('Please enter a glucose value.');
    err.status = 400;

    errorHandler(err, {}, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: 'Please enter a glucose value.' });
    expect(consoleError).not.toHaveBeenCalled();
  });
});
