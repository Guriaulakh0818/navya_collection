'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CustomerLocationState {
  customerState: string;
  customerCity: string;
  customerPincode: string;
  setLocation: (loc: { state: string; city?: string; pincode?: string }) => void;
  clearLocation: () => void;
}

function syncStateCookie(stateName: string) {
  if (typeof document === 'undefined') return;
  if (stateName) {
    document.cookie = `jiivaa_customer_state=${encodeURIComponent(stateName)}; path=/; max-age=2592000; SameSite=Lax`;
  } else {
    document.cookie = 'jiivaa_customer_state=; path=/; max-age=0; SameSite=Lax';
  }
}

export const useLocationStore = create<CustomerLocationState>()(
  persist(
    (set) => ({
      customerState: '',
      customerCity: '',
      customerPincode: '',
      setLocation: ({ state, city = '', pincode = '' }) => {
        const cleanState = state.trim();
        syncStateCookie(cleanState);
        set({
          customerState: cleanState,
          customerCity: city.trim(),
          customerPincode: pincode.trim(),
        });
      },
      clearLocation: () => {
        syncStateCookie('');
        set({ customerState: '', customerCity: '', customerPincode: '' });
      },
    }),
    {
      name: 'jiivaa_customer_location_v1',
    },
  ),
);
