import express, { type Router } from 'express';
import { validate } from 'shared/utils/validate';
import { authenticateTokens } from '../../middleware/authenticate-tokens';
import { handleCreateLab, handleGetActiveLab, handleGetLabStatus, handleGetRunningLabCount } from './lab-controller';
import { createLabSchema } from './lab-schema';

const labRoutes: Router = express.Router();

labRoutes.post('/create', authenticateTokens, validate(createLabSchema), handleCreateLab);

labRoutes.get('/active', authenticateTokens, handleGetActiveLab);
labRoutes.get('/running-count', authenticateTokens, handleGetRunningLabCount);

labRoutes.get('/:labId/status', authenticateTokens, handleGetLabStatus);

export { labRoutes };
