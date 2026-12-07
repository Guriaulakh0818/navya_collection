import { NextRequest } from 'next/server';

import { POST as handleBharatShipWebhook } from '../bharatship/route';
import { POST as handleShiprocketWebhook } from '../shiprocket/route';

/**
 * Unified Logistics Webhook Router (/api/v1/webhooks/logistics)
 * - Routes BharatShip callbacks (Primary) to `/api/v1/webhooks/bharatship`.
 * - Preserves Shiprocket webhook support (Secondary) when Shiprocket signature/payload is detected.
 */
export async function POST(req: NextRequest) {
  const cloned = req.clone();
  const srSecret = process.env.SHIPROCKET_WEBHOOK_SECRET;
  const authHeader = req.headers.get('x-api-key') || req.headers.get('authorization');

  if (srSecret && authHeader && (authHeader === srSecret || authHeader === `Bearer ${srSecret}`)) {
    return handleShiprocketWebhook(req);
  }

  try {
    const body = await cloned.json();
    const isShiprocketPayload = Boolean(
      body && (body.shipment_id !== undefined || body.current_status_id !== undefined),
    );
    if (isShiprocketPayload && body?.client_order_id === undefined) {
      return handleShiprocketWebhook(req);
    }
  } catch {
    // Pass raw request to BharatShip webhook handler
  }

  return handleBharatShipWebhook(req);
}
