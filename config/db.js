const dns = require('dns');
const mongoose = require('mongoose');
const env = require('./env');

mongoose.set('strictQuery', true);

async function connectDB() {
  const opts = { serverSelectionTimeoutMS: 10000 };

  try {
    await mongoose.connect(env.mongoUri, opts);
    console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  } catch (err) {
    // Some local/ISP DNS resolvers on Windows refuse SRV queries for mongodb+srv:// URIs.
    // Retry once using public DNS servers if an SRV lookup error occurred.
    if (env.mongoUri.startsWith('mongodb+srv://') && /querySrv|ECONNREFUSED|EREFUSED/i.test(err.message)) {
      console.warn('SRV DNS lookup failed with system DNS, retrying via public DNS (8.8.8.8, 1.1.1.1)...');
      try {
        dns.setServers(['8.8.8.8', '1.1.1.1']);
        await mongoose.connect(env.mongoUri, opts);
        console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
      } catch (retryErr) {
        console.error('MongoDB connection failed:', retryErr.message);
        process.exit(1);
      }
    } else {
      console.error('MongoDB connection failed:', err.message);
      process.exit(1);
    }
  }

  mongoose.connection.on('error', (err) => console.error('MongoDB error:', err.message));
  mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected'));
}

module.exports = connectDB;
