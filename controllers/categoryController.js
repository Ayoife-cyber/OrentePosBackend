const Category = require('../models/Category');
const Product = require('../models/Product');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { logAudit } = require('../services/auditService');

const DEFAULT_CATEGORIES = [
  { name: 'Main Meals', description: 'Hearty restaurant entrees and platters', sortOrder: 1 },
  { name: 'Small Chops', description: 'Samosa, spring rolls, puff-puff, and grilled bites', sortOrder: 2 },
  { name: 'Snacks', description: 'Light bites and bar snacks', sortOrder: 3 },
  { name: 'Soft Drinks', description: 'Sodas, juices, water, and energy drinks', sortOrder: 4 },
  { name: 'Alcoholic Drinks', description: 'Beers, spirits, and bitters', sortOrder: 5 },
  { name: 'Cocktails', description: 'House cocktails and mocktails', sortOrder: 6 },
  { name: 'Wines', description: 'Red, white, rose, and sparkling wines', sortOrder: 7 },
  { name: 'Other Services', description: 'VIP lounge, hookah, corkage, and extras', sortOrder: 8 },
];

// GET /api/categories
exports.list = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.activeOnly === 'true') filter.isActive = true;

  const [categories, counts] = await Promise.all([
    Category.find(filter).sort({ sortOrder: 1, name: 1 }).lean(),
    Product.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
  ]);

  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
  const enriched = categories.map((cat) => ({
    ...cat,
    productCount: countMap.get(String(cat._id)) || 0,
  }));

  sendSuccess(res, { data: { categories: enriched } });
});

// POST /api/categories (ADMIN)
exports.create = asyncHandler(async (req, res) => {
  const { name, description = '', sortOrder = 0, isActive = true } = req.body;

  const category = await Category.create({
    name,
    description,
    sortOrder: Number(sortOrder) || 0,
    isActive: Boolean(isActive),
  });

  await logAudit({
    user: req.user,
    action: 'CATEGORY_CREATED',
    description: `Created category "${category.name}".`,
    req,
  });

  sendSuccess(res, { status: 201, message: 'Category created.', data: { category } });
});

// POST /api/categories/seed-defaults (ADMIN)
exports.seedDefaults = asyncHandler(async (req, res) => {
  let createdCount = 0;
  for (const item of DEFAULT_CATEGORIES) {
    const slug = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const exists = await Category.exists({ slug });
    if (!exists) {
      await Category.create({ ...item, isActive: true });
      createdCount += 1;
    }
  }

  if (createdCount > 0) {
    await logAudit({
      user: req.user,
      action: 'CATEGORIES_SEEDED',
      description: `Added ${createdCount} default restaurant categories.`,
      req,
    });
  }

  const categories = await Category.find().sort({ sortOrder: 1, name: 1 }).lean();
  sendSuccess(res, {
    message: createdCount > 0 ? `Added ${createdCount} default categories.` : 'All default categories already exist.',
    data: { createdCount, categories },
  });
});

// PUT /api/categories/:id (ADMIN)
exports.update = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) throw new ApiError(404, 'Category not found.');

  const { name, description, sortOrder, isActive } = req.body;
  if (name !== undefined) category.name = name;
  if (description !== undefined) category.description = description;
  if (sortOrder !== undefined) category.sortOrder = Number(sortOrder) || 0;
  if (isActive !== undefined) category.isActive = Boolean(isActive);

  await category.save();

  await logAudit({
    user: req.user,
    action: 'CATEGORY_UPDATED',
    description: `Updated category "${category.name}".`,
    req,
  });

  sendSuccess(res, { message: 'Category updated.', data: { category } });
});

// DELETE /api/categories/:id (ADMIN)
exports.remove = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) throw new ApiError(404, 'Category not found.');

  const linkedProducts = await Product.countDocuments({ category: category._id });
  if (linkedProducts > 0) {
    throw new ApiError(
      400,
      `Cannot delete "${category.name}" because ${linkedProducts} product${linkedProducts === 1 ? '' : 's'} still use it. Move or delete those products first, or deactivate the category.`
    );
  }

  await category.deleteOne();

  await logAudit({
    user: req.user,
    action: 'CATEGORY_DELETED',
    description: `Deleted category "${category.name}".`,
    req,
  });

  sendSuccess(res, { message: 'Category deleted.' });
});
