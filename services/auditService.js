const AuditLog = require('../models/AuditLog');

// Audit logging must never break the request it describes.
exports.logAudit = async ({ user, username, action, description, relatedTransaction, req }) => {
  try {
    await AuditLog.create({
      user: user?._id || user,
      username: username || user?.username,
      action,
      description,
      relatedTransaction,
      ip: req?.ip,
    });
  } catch (err) {
    console.error('Audit log write failed:', err.message);
  }
};
