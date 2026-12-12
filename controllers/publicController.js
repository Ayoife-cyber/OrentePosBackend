const Category = require('../models/Category');
const Product = require('../models/Product');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { getSettingsDoc } = require('../services/settingsService');

// GET /api/public/menu  (public, read-only customer digital menu)
exports.getMenu = asyncHandler(async (_req, res) => {
  const settings = await getSettingsDoc();

  const business = {
    businessName: settings?.businessName || 'Orente Treat and More',
    logo: settings?.logo || '',
    address: settings?.address || '',
    phone: settings?.phone || '',
    whatsappNumber: settings?.whatsappNumber || settings?.phone || '',
    currency: settings?.currency || '₦',
    publicMenuEnabled: settings?.publicMenuEnabled !== false,
    publicMenuTagline: settings?.publicMenuTagline ?? '...Taste the sweetness, Share the delight',
    socialLinks: {
      instagram: settings?.socialLinks?.instagram || '',
      tiktok: settings?.socialLinks?.tiktok || '',
      facebook: settings?.socialLinks?.facebook || '',
      x: settings?.socialLinks?.x || '',
      snapchat: settings?.socialLinks?.snapchat || '',
      website: settings?.socialLinks?.website || '',
    },
  };

  if (!business.publicMenuEnabled) {
    return sendSuccess(res, {
      data: { business, categories: [], products: [] },
    });
  }

  const [categories, rawProducts] = await Promise.all([
    Category.find({ isActive: true })
      .select('_id name description sortOrder')
      .sort({ sortOrder: 1, name: 1 })
      .lean(),
    Product.find({ isAvailable: true })
      .select('_id name description category price image allowPriceOverride')
      .populate('category', '_id name isActive')
      .sort({ name: 1 })
      .lean(),
  ]);

  const products = rawProducts
    .filter((p) => p.category && p.category.isActive !== false)
    .map((p) => ({
      _id: p._id,
      name: p.name,
      description: p.description || '',
      price: p.price,
      image: p.image || '',
      allowPriceOverride: Boolean(p.allowPriceOverride),
      category: { _id: p.category._id, name: p.category.name },
    }));

  sendSuccess(res, {
    data: { business, categories, products },
  });
});
