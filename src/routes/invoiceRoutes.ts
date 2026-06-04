import { Router } from 'express';
import { createInvoiceHandler, getInvoiceHandler } from '../controllers/invoiceController.js';
import { validateCreateInvoice } from '../middlewares/validate.js';

const router = Router();

/**
 * POST /invoice — создание нового счёта
 */
router.post('/', validateCreateInvoice, createInvoiceHandler);

/**
 * GET /invoice/:id — получение текущего статуса счёта
 */
router.get('/:id', getInvoiceHandler);

export default router;
