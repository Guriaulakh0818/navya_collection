import { NextRequest, NextResponse } from 'next/server';

import { BharatShipRateService } from '@/backend/services/shipping/bharatship-rate.service';

/**
 * POST /api/v1/seller/verify/pincode
 * Validates a 6-digit Indian pickup pincode and checks courier pickup serviceability via BharatShip.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const cleanPincode = String(body.pincode || '')
      .replace(/\D/g, '')
      .slice(0, 6);

    if (!/^[1-9][0-9]{5}$/.test(cleanPincode)) {
      return NextResponse.json(
        {
          success: false,
          serviceable: false,
          message: 'Please enter a valid 6-digit Indian pincode (e.g. 125001).',
        },
        { status: 400 },
      );
    }

    // If BharatShip is configured, probe live courier serviceability from seller's pickup pincode
    if (process.env.BHARATSHIP_EMAIL && process.env.BHARATSHIP_PASSWORD) {
      const destProbe = cleanPincode === '110001' ? '400001' : '110001';
      const rateRes = await BharatShipRateService.calculateRates({
        sourcePincode: cleanPincode,
        destinationPincode: destProbe,
        paymentMode: 'PPD',
        invoiceAmount: 500,
        boxes: [{ noBox: 1, length: 10, width: 10, height: 10, weight: 0.5 }],
      }).catch(() => null);

      if (rateRes && rateRes.success && rateRes.couriers.length > 0) {
        return NextResponse.json({
          success: true,
          serviceable: true,
          pincode: cleanPincode,
          couriersCount: rateRes.couriers.length,
          sampleCouriers: rateRes.couriers.slice(0, 4).map((c) => c.name),
          message: `Pincode ${cleanPincode} is courier-serviceable (${rateRes.couriers.length} couriers available).`,
        });
      }

      if (rateRes && !rateRes.success) {
        return NextResponse.json({
          success: true,
          serviceable: false,
          pincode: cleanPincode,
          couriersCount: 0,
          message:
            rateRes.message ||
            `No active couriers found for pickup pincode ${cleanPincode}. Please double-check your pincode.`,
        });
      }
    }

    return NextResponse.json({
      success: true,
      serviceable: true,
      pincode: cleanPincode,
      couriersCount: 0,
      message: `Pincode ${cleanPincode} format validated.`,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        serviceable: false,
        message: error?.message || 'Failed to verify pickup pincode serviceability.',
      },
      { status: 500 },
    );
  }
}
