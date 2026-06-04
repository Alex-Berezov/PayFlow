import { Router } from 'express';
import { webhookHandler } from '../controllers/webhookController.js';
import { verifySignature } from '../middlewares/verifySignature.js';
import { validateWebhook } from '../middlewares/validate.js';

const router = Router();

/**
 * POST /webhook — приём webhook от платёжной системы
 *
 * Цепочка middleware:
 * 1. verifySignature — проверка HMAC, timestamp, nonce
 * 2. validateWebhook — валидация тела запроса
 * 3. webhookHandler — обработка
 */
router.post('/', verifySignature, validateWebhook, webhookHandler);

export default router;
