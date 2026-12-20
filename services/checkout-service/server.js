const { createServiceServer } = require('../../shared/http');
const { buildRoutes } = require('./routes/checkoutRoutes');

const PORT = Number(process.env.CHECKOUT_PORT || 4007);
createServiceServer('checkout-service', PORT, buildRoutes());
