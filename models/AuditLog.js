const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  username: { type: String }, // snapshot, so history survives account changes
  action: { type: String, required: true, index: true },
  description: { type: String, default: '' },
  relatedTransaction: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale' },
  ip: { type: String },
  timestamp: { type: Date, default: Date.now, index: true },
});

module.exports = mongoose.model('AuditLog', auditLogSchema);
