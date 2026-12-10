const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const User = require('../models/User');
const BusinessSettings = require('../models/BusinessSettings');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { signToken, setAuthCookie, clearAuthCookie, COOKIE_NAME, verifyToken } = require('../utils/token');
const { logAudit } = require('../services/auditService');
const { formatSettings } = require('../services/settingsService');

// Compared against when the user does not exist, so response time does not reveal valid usernames.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));

const businessPayload = (s) => formatSettings(s);

// GET /api/auth/setup-status  (public)
exports.setupStatus = asyncHandler(async (_req, res) => {
  const [settings, adminCount] = await Promise.all([
    BusinessSettings.findOne({ key: 'main' }).lean(),
    User.countDocuments({ role: 'ADMIN' }),
  ]);
  sendSuccess(res, {
    data: {
      needsSetup: !settings?.setupCompleted && adminCount === 0,
      setupKeyRequired: Boolean(env.setupKey),
      businessName: settings?.businessName || null,
      logo: settings?.logo || '',
    },
  });
});

// POST /api/auth/setup  (public, works exactly once)
exports.setup = asyncHandler(async (req, res) => {
  const { businessName, fullName, username, email, password, setupKey } = req.body;

  if (env.setupKey && !safeEqual(setupKey || '', env.setupKey)) {
    throw new ApiError(403, 'The setup key is incorrect.');
  }
  if (await User.exists({ role: 'ADMIN' })) {
    throw new ApiError(403, 'Setup has already been completed. Please sign in.');
  }

  // Atomic claim: only one request can flip setupCompleted from not-true to true.
  // A concurrent second request hits the unique "key" index and is rejected.
  try {
    await BusinessSettings.findOneAndUpdate(
      { key: 'main', setupCompleted: { $ne: true } },
      { $set: { setupCompleted: true, businessName } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
  } catch (err) {
    if (err.code === 11000) throw new ApiError(403, 'Setup has already been completed. Please sign in.');
    throw err;
  }

  let user;
  try {
    user = await User.create({ fullName, username, email, password, role: 'ADMIN' });
  } catch (err) {
    // Release the claim so the person can correct the form and try again.
    await BusinessSettings.updateOne({ key: 'main' }, { $set: { setupCompleted: false } });
    throw err;
  }

  user.lastLoginAt = new Date();
  await user.save();

  await logAudit({ user, action: 'SETUP_COMPLETED', description: `First administrator created for "${businessName}".`, req });

  setAuthCookie(res, signToken(user));
  const settings = await BusinessSettings.findOne({ key: 'main' }).lean();
  sendSuccess(res, { status: 201, message: 'Setup complete.', data: { user, business: businessPayload(settings) } });
});

// POST /api/auth/login
exports.login = asyncHandler(async (req, res) => {
  const identifier = req.body.identifier.trim().toLowerCase();
  const { password } = req.body;

  const user = await User.findOne({ $or: [{ username: identifier }, { email: identifier }] }).select('+password +activeSessionId');
  const passwordOk = await bcrypt.compare(password, user?.password || DUMMY_HASH);

  if (!user || !passwordOk) {
    await logAudit({ user: user || undefined, username: identifier, action: 'LOGIN_FAILED', description: 'Incorrect credentials.', req });
    throw new ApiError(401, 'Incorrect username or password.');
  }
  if (!user.isActive) {
    await logAudit({ user, action: 'LOGIN_BLOCKED', description: 'Deactivated account tried to sign in.', req });
    throw new ApiError(403, 'This account is deactivated. Contact an administrator.');
  }

  let sessionId = null;
  let replacedPrevious = false;
  if (user.role === 'CASHIER') {
    replacedPrevious = Boolean(user.activeSessionId);
    sessionId = crypto.randomBytes(24).toString('hex');
    user.activeSessionId = sessionId;
  }

  user.lastLoginAt = new Date();
  await user.save({ validateModifiedOnly: true });
  await logAudit({
    user,
    action: 'LOGIN',
    description: replacedPrevious ? 'Signed in (previous device session ended).' : 'Signed in.',
    req,
  });

  setAuthCookie(res, signToken(user, sessionId));
  const settings = await BusinessSettings.findOne({ key: 'main' }).lean();
  sendSuccess(res, { message: 'Signed in.', data: { user, business: businessPayload(settings) } });
});

// POST /api/auth/logout  (always clears the cookie, even if the session already expired)
exports.logout = asyncHandler(async (req, res) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (token) {
    try {
      const { sub, sid } = verifyToken(token);
      if (sid) {
        await User.updateOne({ _id: sub, activeSessionId: sid }, { $set: { activeSessionId: null } });
      }
      await logAudit({ user: sub, action: 'LOGOUT', description: 'Signed out.', req });
    } catch (_) {
      /* expired or invalid token: nothing to log */
    }
  }
  clearAuthCookie(res);
  sendSuccess(res, { message: 'Signed out.' });
});

// GET /api/auth/me
exports.me = asyncHandler(async (req, res) => {
  const settings = await BusinessSettings.findOne({ key: 'main' }).lean();
  sendSuccess(res, { data: { user: req.user, business: businessPayload(settings) } });
});

// PUT /api/auth/password
exports.changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (currentPassword === newPassword) {
    throw new ApiError(400, 'New password must be different from your current password.');
  }

  const user = await User.findById(req.user._id).select('+password +activeSessionId');
  if (!user) throw new ApiError(404, 'Account not found.');

  const ok = await bcrypt.compare(currentPassword, user.password);
  if (!ok) {
    throw new ApiError(400, 'Current password is incorrect.');
  }

  let sessionId = null;
  if (user.role === 'CASHIER') {
    sessionId = crypto.randomBytes(24).toString('hex');
    user.activeSessionId = sessionId;
  }

  user.password = newPassword;
  await user.save();

  await logAudit({
    user,
    action: 'PASSWORD_CHANGED',
    description: 'Changed own account password (other active sessions revoked).',
    req,
  });

  // Issue a fresh cookie for this session while invalidating older tokens on other devices
  setAuthCookie(res, signToken(user, sessionId));
  sendSuccess(res, { message: 'Password updated successfully.' });
});
