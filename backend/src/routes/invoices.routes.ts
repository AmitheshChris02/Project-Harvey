import { Router } from 'express';
import { authenticate } from '../middleware/authentication';
import { authorize } from '../middleware/authorization';
import * as InvoiceController from '../controllers/invoice.controller';

const router = Router();

router.use(authenticate);
router.post('/', authorize('invoices:create'), InvoiceController.createInvoice);
router.post('/:id/acknowledge', authorize('invoices:acknowledge'), InvoiceController.acknowledgeInvoice);
router.post('/:id/dispute', authorize('invoices:dispute'), InvoiceController.disputeInvoice);
router.post('/:id/verify', authorize('invoices:verify'), InvoiceController.verifyInvoice);
router.post('/:id/request-purchase', authorize('invoices:request-purchase'), InvoiceController.requestPurchase);
router.post('/:id/offer', authorize('invoices:offer'), InvoiceController.makeOffer);
router.post('/:id/accept-offer', authorize('invoices:accept-offer'), InvoiceController.acceptOffer);

export default router;
