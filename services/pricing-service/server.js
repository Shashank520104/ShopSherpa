const { createServiceServer } = require('../../shared/http');
const { buildRoutes } = require('./routes/pricingRoutes');

const PORT = Number(process.env.PRICING_PORT || 4005);
createServiceServer('pricing-service', PORT, buildRoutes());
