import { bharatshipClient } from '@/backend/lib/bharatship';
import { BHARATSHIP_CONFIG } from '@/shared/config/bharatship';

import type { NormalizedTrackingStatus, ShiprocketTrackingCheckpoint } from './types';

export interface BharatShipStatusMeta {
  code: number;
  title: string;
  normalizedStatus: NormalizedTrackingStatus;
  rtoStatus: 'RTO_INITIATED' | 'RTO_IN_TRANSIT' | 'RTO_DELIVERED' | null;
}

export const BHARATSHIP_STATUS_MAP: Record<number, BharatShipStatusMeta> = {
  1: { code: 1, title: 'Booked', normalizedStatus: 'PACKED', rtoStatus: null },
  2: { code: 2, title: 'Manifested', normalizedStatus: 'PACKED', rtoStatus: null },
  3: { code: 3, title: 'Picked', normalizedStatus: 'IN_TRANSIT', rtoStatus: null },
  4: { code: 4, title: 'In Transit', normalizedStatus: 'IN_TRANSIT', rtoStatus: null },
  5: { code: 5, title: 'Delivered', normalizedStatus: 'DELIVERED', rtoStatus: null },
  6: { code: 6, title: 'Cancelled', normalizedStatus: 'CANCELLED', rtoStatus: null },
  7: { code: 7, title: 'RTO', normalizedStatus: 'RTO_INITIATED', rtoStatus: 'RTO_INITIATED' },
  8: { code: 8, title: 'Failed', normalizedStatus: 'CANCELLED', rtoStatus: null },
  10: { code: 10, title: 'Pickup Pending', normalizedStatus: 'PICKUP_SCHEDULED', rtoStatus: null },
  11: { code: 11, title: 'NDR', normalizedStatus: 'UNDELIVERED', rtoStatus: null },
  12: {
    code: 12,
    title: 'RTO-IT',
    normalizedStatus: 'RTO_IN_TRANSIT',
    rtoStatus: 'RTO_IN_TRANSIT',
  },
  13: {
    code: 13,
    title: 'RTO-Pending',
    normalizedStatus: 'RTO_INITIATED',
    rtoStatus: 'RTO_INITIATED',
  },
  14: {
    code: 14,
    title: 'RTO-Dispatched',
    normalizedStatus: 'RTO_IN_TRANSIT',
    rtoStatus: 'RTO_IN_TRANSIT',
  },
  15: { code: 15, title: 'LOST', normalizedStatus: 'RTO', rtoStatus: null },
  16: { code: 16, title: 'Out For Pickup', normalizedStatus: 'PICKUP_SCHEDULED', rtoStatus: null },
  17: { code: 17, title: 'On-Process', normalizedStatus: 'PACKED', rtoStatus: null },
  19: { code: 19, title: 'RTS', normalizedStatus: 'RTO_INITIATED', rtoStatus: 'RTO_INITIATED' },
  20: { code: 20, title: 'Dispatched', normalizedStatus: 'IN_TRANSIT', rtoStatus: null },
  21: { code: 21, title: 'Not Picked', normalizedStatus: 'PICKUP_SCHEDULED', rtoStatus: null },
  22: {
    code: 22,
    title: 'Out For Delivery',
    normalizedStatus: 'OUT_FOR_DELIVERY',
    rtoStatus: null,
  },
  23: {
    code: 23,
    title: 'RTO OFD',
    normalizedStatus: 'RTO_IN_TRANSIT',
    rtoStatus: 'RTO_IN_TRANSIT',
  },
  26: { code: 26, title: 'Pickup Created', normalizedStatus: 'PICKUP_SCHEDULED', rtoStatus: null },
  27: {
    code: 27,
    title: 'Pickup Not Done',
    normalizedStatus: 'PICKUP_SCHEDULED',
    rtoStatus: null,
  },
  28: { code: 28, title: 'Draft Order', normalizedStatus: 'PENDING', rtoStatus: null },
};

const TITLE_LOOKUP = new Map<string, BharatShipStatusMeta>(
  Object.values(BHARATSHIP_STATUS_MAP).map((m) => [m.title.toLowerCase(), m]),
);

/**
 * Normalizes a BharatShip numeric status code (1..28) or title string into our internal status.
 * IMPORTANT: BharatShip status codes differ from Shiprocket (e.g. BharatShip 5 = Delivered, 11 = NDR).
 */
export function normalizeBharatShipStatus(
  statusCode?: number | string | null,
  statusTitle?: string | null,
): {
  code?: number;
  title: string;
  normalizedStatus: NormalizedTrackingStatus;
  rtoStatus: 'RTO_INITIATED' | 'RTO_IN_TRANSIT' | 'RTO_DELIVERED' | null;
} {
  if (statusCode !== undefined && statusCode !== null && String(statusCode).trim() !== '') {
    const num = Number(statusCode);
    if (!Number.isNaN(num) && BHARATSHIP_STATUS_MAP[num]) {
      return BHARATSHIP_STATUS_MAP[num];
    }
  }

  const cleanTitle = String(statusTitle || '').trim();
  const lower = cleanTitle.toLowerCase();
  const exact = TITLE_LOOKUP.get(lower);
  if (exact) return exact;

  // Text fallback for minor wording variations in scan/webhook titles
  if (lower.includes('rto delivered') || lower.includes('rto_delivered')) {
    return {
      code: 7,
      title: cleanTitle || 'RTO Delivered',
      normalizedStatus: 'RTO_DELIVERED',
      rtoStatus: 'RTO_DELIVERED',
    };
  }
  if (lower.includes('rto')) {
    const isTransit =
      lower.includes('it') ||
      lower.includes('dispatch') ||
      lower.includes('ofd') ||
      lower.includes('transit');
    return {
      code: isTransit ? 12 : 7,
      title: cleanTitle || 'RTO',
      normalizedStatus: isTransit ? 'RTO_IN_TRANSIT' : 'RTO_INITIATED',
      rtoStatus: isTransit ? 'RTO_IN_TRANSIT' : 'RTO_INITIATED',
    };
  }
  if (lower.includes('out for delivery') || lower === 'ofd') {
    return BHARATSHIP_STATUS_MAP[22];
  }
  if (lower.includes('delivered')) {
    return BHARATSHIP_STATUS_MAP[5];
  }
  if (lower.includes('ndr') || lower.includes('undelivered')) {
    return BHARATSHIP_STATUS_MAP[11];
  }
  if (lower.includes('cancel') || lower.includes('failed')) {
    return BHARATSHIP_STATUS_MAP[6];
  }
  if (lower.includes('in transit') || lower.includes('picked') || lower.includes('dispatch')) {
    return BHARATSHIP_STATUS_MAP[4];
  }
  if (lower.includes('pickup')) {
    return BHARATSHIP_STATUS_MAP[10];
  }
  if (lower.includes('book') || lower.includes('manifest') || lower.includes('process')) {
    return BHARATSHIP_STATUS_MAP[1];
  }

  return {
    title: cleanTitle || 'Pending',
    normalizedStatus: 'PENDING',
    rtoStatus: null,
  };
}

export interface BharatShipTrackResult {
  success: boolean;
  message: string;
  awb: string;
  statusCode?: number;
  statusTitle: string;
  normalizedStatus: NormalizedTrackingStatus;
  rtoStatus: 'RTO_INITIATED' | 'RTO_IN_TRANSIT' | 'RTO_DELIVERED' | null;
  courierName?: string;
  etd?: string;
  checkpoints: ShiprocketTrackingCheckpoint[];
  raw?: any;
}

export class BharatShipTrackingService {
  /**
   * Calls POST https://app.bharatship.com/api/v1/tracking-order with `{ awb }`.
   */
  static async trackByAwb(awb: string): Promise<BharatShipTrackResult> {
    const cleanAwb = String(awb || '').trim();
    if (!cleanAwb) {
      return {
        success: false,
        message: 'Valid AWB number is required for tracking.',
        awb: '',
        statusTitle: 'Pending',
        normalizedStatus: 'PENDING',
        rtoStatus: null,
        checkpoints: [],
      };
    }

    const response = await bharatshipClient.post(BHARATSHIP_CONFIG.endpoints.TRACKING_ORDER, {
      awb: cleanAwb,
    });
    const respData = response.data || {};
    const trackRoot = respData.data || respData;

    const rawCode =
      trackRoot.status_code ??
      trackRoot.status_id ??
      trackRoot.current_status_code ??
      trackRoot.state_code;
    const rawTitle =
      trackRoot.current_status ||
      trackRoot.status_title ||
      trackRoot.status_label ||
      (typeof trackRoot.status === 'string' ? trackRoot.status : '') ||
      '';

    const mapped = normalizeBharatShipStatus(rawCode, rawTitle);

    const rawScans: any[] =
      trackRoot.scans ||
      trackRoot.tracking_data ||
      trackRoot.activities ||
      trackRoot.history ||
      trackRoot.checkpoints ||
      [];

    const checkpoints: ShiprocketTrackingCheckpoint[] = Array.isArray(rawScans)
      ? rawScans.map((scan: any) => {
          const scanMapped = normalizeBharatShipStatus(
            scan.status_code ?? scan.code,
            scan.status || scan.activity || scan.remark || scan.instructions,
          );
          return {
            date: String(
              scan.date ||
                scan.timestamp ||
                scan.updated_at ||
                scan.scan_date_time ||
                new Date().toISOString(),
            ),
            status: scanMapped.normalizedStatus,
            activity: String(
              scan.activity || scan.remark || scan.instructions || scan.status || scanMapped.title,
            ),
            location: String(scan.location || scan.scanned_location || scan.city || ''),
            sr_status_label: scanMapped.title,
          };
        })
      : [];

    // Re-evaluate final status from latest scan if root status omitted
    const effective =
      rawCode !== undefined || rawTitle
        ? mapped
        : checkpoints[0]
          ? normalizeBharatShipStatus(
              undefined,
              checkpoints[0].sr_status_label || checkpoints[0].status,
            )
          : mapped;

    return {
      success: true,
      message: respData.message || 'BharatShip tracking retrieved successfully.',
      awb: cleanAwb,
      statusCode: effective.code,
      statusTitle: effective.title,
      normalizedStatus: effective.normalizedStatus,
      rtoStatus: effective.rtoStatus,
      courierName: trackRoot.courier_name || trackRoot.courier || undefined,
      etd: trackRoot.etd || trackRoot.edd || trackRoot.expected_delivery_date || undefined,
      checkpoints,
      raw: respData,
    };
  }
}
