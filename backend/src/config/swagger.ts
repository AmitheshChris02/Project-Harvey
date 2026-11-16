import swaggerUi from 'swagger-ui-express';
import { swaggerSpec } from './swagger.spec';
import { Express } from 'express';

export function setupSwagger(app: Express) {
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
    customSiteTitle: 'TASR API Docs',
  }));
}
