//URL 연결
import { Router } from 'express';

import { authMiddleware } from '../../common/middleware/auth.middleware';
import {
  cancelEntirePayment,
  cancelPaymentItems,
  completePayment,
  confirmPayment,
  receiveWebhook,
} from './payment.controller';

const router = Router();

router.post('/webhook', receiveWebhook); //포트원에서 보내는 웹훅 수신 용도
router.post('/confirm', authMiddleware, confirmPayment); //수동 승인 api
router.post('/complete', authMiddleware, completePayment); //기존 자동 승인 전용 api
router.post('/:paymentId/cancel-all', authMiddleware, cancelEntirePayment); //전체 취소
router.post('/:paymentId/cancel', authMiddleware, cancelPaymentItems); //부분 취소

export default router;
