import { Router } from 'express';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import * as MarketplaceController from '../controllers/marketplace.controller';

const router = Router();

router.use(authenticate);
router.get('/listings', authorize('marketplace:read'), MarketplaceController.getListings);
router.post('/listings', authorize('marketplace:list'), MarketplaceController.createListing);
router.post('/listings/:id/orders', authorize('marketplace:order'), MarketplaceController.createOrder);
router.post('/listings/:id/cancel', authorize('marketplace:cancel'), MarketplaceController.cancelListing);

export default router;
