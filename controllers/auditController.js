const mongoose = require('mongoose');
const AuditLog = require('../models/AuditLog');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

// GET /api/audit-logs (ADMIN)
exports.list = asyncHandler(async (req, res) => {
  const { action, user, page = 1, limit = 30 } = req.query;
  const filter = {};

  if (action && action.trim()) filter.action = action.trim();
  if (user && mongoose.Types.ObjectId.isValid(user)) filter.user = user;

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 30));

  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ timestamp: -1 })
      .skip((pageNum - 1) * pageSize)
      .limit(pageSize)
      .populate('user', 'fullName username role')
      .populate('relatedTransaction', 'receiptNumber total paymentStatus')
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  sendSuccess(res, {
    data: {
      logs,
      pagination: {
        page: pageNum,
        limit: pageSize,
        total,
        pages: Math.max(1, Math.ceil(total / pageSize)),
      },
    },
  });
});
