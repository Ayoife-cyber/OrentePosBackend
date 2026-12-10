const jwt = require('jsonwebtoken');
const env = require('../config/env');

const COOKIE_NAME = 'pos_token';

// Frontend (Vercel) and API (Render) are on different sites in production,
// so the cookie must be SameSite=None; Secure there. Locally Lax is fine.
const baseCookie = () => ({
  httpOnly: true,
  secure: env.isProd,
  sameSite: env.isProd ? 'none' : 'lax',
  path: '/',
});

exports.COOKIE_NAME = COOKIE_NAME;

exports.signToken = (user) =>
  jwt.sign({ sub: user._id.toString(), role: user.role }, env.jwtSecret, {
    expiresIn: `${env.jwtExpiresHours}h`,
  });

exports.verifyToken = (token) => jwt.verify(token, env.jwtSecret);

exports.setAuthCookie = (res, token) =>
  res.cookie(COOKIE_NAME, token, { ...baseCookie(), maxAge: env.jwtExpiresHours * 3600 * 1000 });

exports.clearAuthCookie = (res) => res.clearCookie(COOKIE_NAME, baseCookie());
