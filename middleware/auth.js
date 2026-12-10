const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { COOKIE_NAME, verifyToken } = require('../utils/token');

// Loads the user from the database on every request, so deactivation
// and role changes take effect immediately.
exports.protect = asyncHandler(async (req, _res, next) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) throw new ApiError(401, 'Please sign in to continue.');

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    throw new ApiError(401, err.name === 'TokenExpiredError' ? 'Your session has expired. Please sign in again.' : 'Invalid session. Please sign in again.');
  }

  const user = await User.findById(payload.sub).select('+activeSessionId');
  if (!user) throw new ApiError(401, 'This account no longer exists.');
  if (!user.isActive) throw new ApiError(403, 'This account is deactivated. Contact an administrator.');

  // Immediately invalidate sessions minted before a password change or admin password reset.
  if (user.passwordChangedAt && payload.iat && payload.iat * 1000 < user.passwordChangedAt.getTime()) {
    throw new ApiError(401, 'Your password was changed. Please sign in again.');
  }

  // Enforce single active device for CASHIER accounts (ADMIN accounts may stay logged in on multiple devices).
  if (user.role === 'CASHIER') {
    if (!payload.sid || !user.activeSessionId || payload.sid !== user.activeSessionId) {
      throw new ApiError(401, 'This cashier account was signed in on another device. Only one device is allowed at a time.');
    }
  }

  req.user = user;
  next();
});

exports.authorize = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new ApiError(403, 'You do not have permission to do this.'));
  }
  next();
};
