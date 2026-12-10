const mongoose = require('mongoose');
const Product = require('../models/Product');
const Category = require('../models/Category');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { logAudit } = require('../services/auditService');
const { isValidImageValue, roundMoney } = require('../utils/money');

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// GET /api/products
exports.list = asyncHandler(async (req, res) => {
  const { search, category, availableOnly } = req.query;
  const filter = {};

  if (availableOnly === 'true') filter.isAvailable = true;
  if (category && mongoose.Types.ObjectId.isValid(category)) {
    filter.category = category;
  }
  if (search && search.trim()) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [{ name: rx }, { description: rx }];
  }

  const products = await Product.find(filter)
    .populate('category', 'name isActive')
    .sort({ name: 1 })
    .lean();

  // If availableOnly is requested (POS Checkout), also hide items belonging to deactivated categories
  const filtered =
    availableOnly === 'true'
      ? products.filter((p) => p.category && p.category.isActive !== false)
      : products;

  sendSuccess(res, { data: { products: filtered } });
});

// GET /api/products/:id
exports.getOne = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id).populate('category', 'name isActive').lean();
  if (!product) throw new ApiError(404, 'Product not found.');
  sendSuccess(res, { data: { product } });
});

// POST /api/products (ADMIN)
exports.create = asyncHandler(async (req, res) => {
  const {
    name,
    description = '',
    category,
    price,
    image = '',
    allowPriceOverride = false,
    isAvailable = true,
  } = req.body;

  const cat = await Category.findById(category);
  if (!cat) throw new ApiError(400, 'Selected category does not exist.');

  if (!isValidImageValue(image)) {
    throw new ApiError(400, 'Product image must be a valid HTTP(S) URL or uploaded image under 1.8 MB.');
  }

  const product = await Product.create({
    name,
    description,
    category: cat._id,
    price: roundMoney(price),
    image: (image || '').trim(),
    allowPriceOverride: Boolean(allowPriceOverride),
    isAvailable: Boolean(isAvailable),
  });

  await product.populate('category', 'name isActive');

  await logAudit({
    user: req.user,
    action: 'PRODUCT_CREATED',
    description: `Created product "${product.name}" (${product.price}${product.allowPriceOverride ? ', variable price enabled' : ''}).`,
    req,
  });

  sendSuccess(res, { status: 201, message: 'Product added to menu.', data: { product } });
});

// PUT /api/products/:id (ADMIN)
exports.update = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) throw new ApiError(404, 'Product not found.');

  const { name, description, category, price, image, allowPriceOverride, isAvailable } = req.body;

  if (category !== undefined) {
    const cat = await Category.findById(category);
    if (!cat) throw new ApiError(400, 'Selected category does not exist.');
    product.category = cat._id;
  }
  if (image !== undefined) {
    if (!isValidImageValue(image)) {
      throw new ApiError(400, 'Product image must be a valid HTTP(S) URL or uploaded image under 1.8 MB.');
    }
    product.image = (image || '').trim();
  }
  if (name !== undefined) product.name = name;
  if (description !== undefined) product.description = description;
  if (price !== undefined) product.price = roundMoney(price);
  if (allowPriceOverride !== undefined) product.allowPriceOverride = Boolean(allowPriceOverride);
  if (isAvailable !== undefined) product.isAvailable = Boolean(isAvailable);

  await product.save();
  await product.populate('category', 'name isActive');

  await logAudit({
    user: req.user,
    action: 'PRODUCT_UPDATED',
    description: `Updated product "${product.name}" (price: ${product.price}, variable: ${product.allowPriceOverride}, available: ${product.isAvailable}).`,
    req,
  });

  sendSuccess(res, { message: 'Product updated.', data: { product } });
});

// DELETE /api/products/:id (ADMIN)
exports.remove = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) throw new ApiError(404, 'Product not found.');

  const productName = product.name;
  await product.deleteOne();

  // Historical sales retain productName & unitPrice snapshots independently.
  await logAudit({
    user: req.user,
    action: 'PRODUCT_DELETED',
    description: `Deleted product "${productName}" from menu.`,
    req,
  });

  sendSuccess(res, { message: 'Product deleted.' });
});
