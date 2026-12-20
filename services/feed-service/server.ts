import { createServiceServer } from '../../shared/http.ts';
import { buildRoutes } from './routes/feedRoutes.ts';

const PORT = Number(process.env.FEED_PORT || 4004);
createServiceServer('feed-service', PORT, buildRoutes(), { maxBodyBytes: 50 * 1024 * 1024 });
