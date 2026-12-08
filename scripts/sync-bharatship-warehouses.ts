/**
 * One-shot BharatShip verification & seller warehouse sync script.
 * Usage:
 *   npx tsx scripts/sync-bharatship-warehouses.ts
 *
 * Ensures DB columns exist, authenticates with BharatShip, lists existing warehouses,
 * syncs all seller shops to BharatShip, and runs a non-destructive Rate Calculator check.
 */
import fs from 'node:fs';
import path from 'node:path';

import { ensureSellerComplianceSchema } from '../src/backend/lib/seller-schema-guard';
import { ensureBharatShipShippingSchema } from '../src/backend/lib/shipping-schema-guard';
import { authenticateBharatShip } from '../src/backend/services/shipping/bharatship-auth';
import { BharatShipRateService } from '../src/backend/services/shipping/bharatship-rate.service';
import { PickupLocationService } from '../src/backend/services/shipping/pickup-location.service';

function loadEnvFiles() {
  const candidates = process.env.ENV_FILE ? [process.env.ENV_FILE] : ['.env.local', '.env'];
  for (const rel of candidates) {
    const abs = path.resolve(process.cwd(), rel);
    if (!fs.existsSync(abs)) continue;
    const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env.ENV_FILE || !(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

loadEnvFiles();

async function main() {
  console.log('1. Ensuring DB compliance & BharatShip schema columns exist...');
  await ensureSellerComplianceSchema();
  await ensureBharatShipShippingSchema();

  if (!process.env.BHARATSHIP_EMAIL || !process.env.BHARATSHIP_PASSWORD) {
    console.error(
      'Missing BHARATSHIP_EMAIL or BHARATSHIP_PASSWORD in .env / .env.local. Please configure them first.',
    );
    process.exit(1);
  }

  console.log('2. Testing BharatShip authentication...');
  const auth = await authenticateBharatShip();
  if (!auth.success) {
    console.error('Auth failed:', auth.message);
    process.exit(1);
  }
  console.log('Auth succeeded! Token prefix:', auth.token?.slice(0, 14) + '...');

  console.log('3. Fetching existing BharatShip warehouses...');
  const listRes = await PickupLocationService.listBharatShipWarehouses();
  console.log('Remote warehouses found:', listRes.warehouses.length);

  console.log('4. Syncing all active seller shop pickup locations...');
  const syncRes = await PickupLocationService.syncAllShopPickupLocations();
  console.log('Sync complete:', {
    totalShops: syncRes.totalShops,
    synced: syncRes.synced,
    failed: syncRes.failed,
  });

  console.log('5. Running sample Rate Calculator probe (110019 -> 121001)...');
  const rateRes = await BharatShipRateService.calculateRates({
    sourcePincode: '110019',
    destinationPincode: '121001',
    paymentMode: 'PPD',
    invoiceAmount: 1000,
    boxes: [{ noBox: 1, length: 10, width: 10, height: 10, weight: 0.5 }],
  });
  console.log('Rate check:', {
    success: rateRes.success,
    couriersReturned: rateRes.couriers.length,
    message: rateRes.message,
  });

  process.exit(0);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
