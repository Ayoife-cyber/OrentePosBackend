const ApiError = require('../utils/ApiError');

// Cookies are SameSite=None in production, so state-changing requests must carry
// a custom header. Browsers will not let another site send it without a CORS
// preflight, which our CORS allow-list rejects.
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

module.exports = (req, _res, next) => {
  if (SAFE.has(req.method)) return next();
  if (req.get('x-requested-with') !== 'pos-app') {
    return next(new ApiError(403, 'Request blocked.'));
  }
  next();
};
