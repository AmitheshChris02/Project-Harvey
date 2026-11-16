import { Router } from 'express';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import * as AssetController from '../controllers/asset.controller';

const router = Router();

router.use(authenticate);
router.post('/', authorize('assets:create'), AssetController.createAsset);
router.get('/', authorize('assets:read'), AssetController.listAssets);
router.get('/:assetId', authorize('assets:read'), AssetController.getAsset);
router.get('/:assetId/history', authorize('assets:read'), AssetController.getAssetHistory);
router.post('/:assetId/documents', authorize('assets:create'), AssetController.uploadDocument);

export default router;
