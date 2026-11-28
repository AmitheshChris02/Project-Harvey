import swaggerUi from 'swagger-ui-express';
import { swaggerSpec } from './swagger.spec';
import { railPaths } from './swagger.rail';
import { Express } from 'express';

export function setupSwagger(app: Express) {
  const spec = swaggerSpec as { paths?: Record<string, unknown>; components?: Record<string, unknown> };
  const merged = {
    ...spec,
    paths: { ...(spec.paths ?? {}), ...railPaths() },
    components: { ...(spec.components ?? {}), securitySchemes: { ...((spec.components?.securitySchemes as object) ?? {}), bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
  };
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(merged, { customSiteTitle: 'TASR API Docs' }));
  // also keep /api/docs as an alias
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(merged, { customSiteTitle: 'TASR API Docs' }));
}
