const { createServiceServer } = require('../../shared/http');
const { buildRoutes } = require('./routes/feedRoutes');

const PORT = Number(process.env.FEED_PORT || 4004);
createServiceServer('feed-service', PORT, buildRoutes(), { maxBodyBytes: 50 * 1024 * 1024 });
