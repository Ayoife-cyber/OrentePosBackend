const User = require('../models/User');
const Sale = require('../models/Sale');
const AuditLog = require('../models/AuditLog');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { logAudit } = require('../services/auditService');
const { roundMoney } = require('../utils/money');

// GET /api/staff (ADMIN)
exports.list = asyncHandler(async (_req, res) => {
  const [staff, salesStats] = await Promise.all([
    User.find().sort({ role: 1, createdAt: -1 }).lean(),
    Sale.aggregate([
      {
        $group: {
          _id: '$cashier',
          salesCount: { $sum: 1 },
          totalCollected: { $sum: '$amountPaid' },
          totalRefunded: { $sum: '$refundedAmount' },
          lastSaleAt: { $max: '$createdAt' },
        },
      },
    ]),
  ]);

  const statMap = new Map(salesStats.map((s) => [String(s._id), s]));
  const enriched = staff.map((u) => {
    const st = statMap.get(String(u._id));
    const { password, __v, ...safe } = u;
    return {
      ...safe,
      activity: {
        salesCount: st?.salesCount || 0,
        netSales: roundMoney(Math.max(0, (st?.totalCollected || 0) - (st?.totalRefunded || 0))),
        lastSaleAt: st?.lastSaleAt || null,
      },
    };
  });

  sendSuccess(res, { data: { staff: enriched } });
});

// POST /api/staff (ADMIN)
exports.create = asyncHandler(async (req, res) => {
  const { fullName, username, email, password, role = 'CASHIER' } = req.body;

  const staff = await User.create({
    fullName,
    username,
    email,
    password,
    role,
    isActive: true,
  });

  await logAudit({
    user: req.user,
    action: 'STAFF_CREATED',
    description: `Created ${role} account for ${staff.fullName} (@${staff.username}).`,
    req,
  });

  sendSuccess(res, { status: 201, message: 'Staff account created.', data: { staff } });
});

// PUT /api/staff/:id (ADMIN)
exports.update = asyncHandler(async (req, res) => {
  const target = await User.findById(req.params.id);
  if (!target) throw new ApiError(404, 'Staff member not found.');

  const { fullName, username, email, role, isActive, password } = req.body;
  const isSelf = String(target._id) === String(req.user._id);

  // Prevent locking out the last active administrator
  if (target.role === 'ADMIN' && (role === 'CASHIER' || isActive === false)) {
    const activeAdmins = await User.countDocuments({ role: 'ADMIN', isActive: true, _id: { $ne: target._id } });
    if (activeAdmins === 0) {
      throw new ApiError(400, 'At least one active administrator account is required.');
    }
    if (isSelf && isActive === false) {
      throw new ApiError(400, 'You cannot deactivate your own account.');
    }
  }

  const changes = [];
  if (fullName !== undefined && fullName !== target.fullName) {
    target.fullName = fullName;
    changes.push('name');
  }
  if (username !== undefined && username !== target.username) {
    target.username = username;
    changes.push('username');
  }
  if (email !== undefined && email !== target.email) {
    target.email = email;
    changes.push('email');
  }
  if (role !== undefined && role !== target.role) {
    target.role = role;
    changes.push(`role -> ${role}`);
  }
  if (isActive !== undefined && Boolean(isActive) !== target.isActive) {
    target.isActive = Boolean(isActive);
    changes.push(target.isActive ? 'activated' : 'deactivated');
  }
  if (password) {
    target.password = password;
    changes.push('password reset');
  }

  await target.save();

  await logAudit({
    user: req.user,
    action: password ? 'STAFF_PASSWORD_RESET' : 'STAFF_UPDATED',
    description: `Updated staff @${target.username}${changes.length ? ` (${changes.join(', ')})` : ''}.`,
    req,
  });

  sendSuccess(res, { message: 'Staff account updated.', data: { staff: target } });
});

// DELETE /api/staff/:id (ADMIN) - deactivates account to preserve financial & audit history
exports.remove = asyncHandler(async (req, res) => {
  const target = await User.findById(req.params.id);
  if (!target) throw new ApiError(404, 'Staff member not found.');

  if (String(target._id) === String(req.user._id)) {
    throw new ApiError(400, 'You cannot deactivate your own account.');
  }

  if (target.role === 'ADMIN') {
    const otherActiveAdmins = await User.countDocuments({ role: 'ADMIN', isActive: true, _id: { $ne: target._id } });
    if (otherActiveAdmins === 0) {
      throw new ApiError(400, 'Cannot deactivate the only active administrator.');
    }
  }

  target.isActive = false;
  await target.save();

  await logAudit({
    user: req.user,
    action: 'STAFF_DEACTIVATED',
    description: `Deactivated staff account @${target.username} (${target.fullName}).`,
    req,
  });

  sendSuccess(res, { message: 'Staff account deactivated.', data: { staff: target } });
});

// GET /api/staff/:id/activity (ADMIN)
exports.activity = asyncHandler(async (req, res) => {
  const target = await User.findById(req.params.id).lean();
  if (!target) throw new ApiError(404, 'Staff member not found.');

  const [recentSales, logs] = await Promise.all([
    Sale.find({ cashier: target._id }).sort({ createdAt: -1 }).limit(15).lean(),
    AuditLog.find({ user: target._id }).sort({ timestamp: -1 }).limit(30).lean(),
  ]);

  const { password, __v, ...safeUser } = target;
  sendSuccess(res, { data: { staff: safeUser, recentSales, logs } });
});
