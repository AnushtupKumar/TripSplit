export interface CurrencyInfo {
  code: string;
  symbol: string;
  name: string;
  minorDecimals: number;
  defaultRateToINR: number;
}

export const SUPPORTED_CURRENCIES: Record<string, CurrencyInfo> = {
  INR: {
    code: 'INR',
    symbol: '₹',
    name: 'Indian Rupee',
    minorDecimals: 2,
    defaultRateToINR: 1,
  },
  USD: {
    code: 'USD',
    symbol: '$',
    name: 'US Dollar',
    minorDecimals: 2,
    defaultRateToINR: 84.0,
  },
  EUR: {
    code: 'EUR',
    symbol: '€',
    name: 'Euro',
    minorDecimals: 2,
    defaultRateToINR: 91.0,
  },
  GBP: {
    code: 'GBP',
    symbol: '£',
    name: 'British Pound',
    minorDecimals: 2,
    defaultRateToINR: 106.0,
  },
  JPY: {
    code: 'JPY',
    symbol: '¥',
    name: 'Japanese Yen',
    minorDecimals: 0,
    defaultRateToINR: 0.56,
  },
  AUD: {
    code: 'AUD',
    symbol: 'A$',
    name: 'Australian Dollar',
    minorDecimals: 2,
    defaultRateToINR: 55.0,
  },
  CAD: {
    code: 'CAD',
    symbol: 'C$',
    name: 'Canadian Dollar',
    minorDecimals: 2,
    defaultRateToINR: 61.0,
  },
  SGD: {
    code: 'SGD',
    symbol: 'S$',
    name: 'Singapore Dollar',
    minorDecimals: 2,
    defaultRateToINR: 63.0,
  },
  THB: {
    code: 'THB',
    symbol: '฿',
    name: 'Thai Baht',
    minorDecimals: 2,
    defaultRateToINR: 2.45,
  },
  AED: {
    code: 'AED',
    symbol: 'د.إ',
    name: 'UAE Dirham',
    minorDecimals: 2,
    defaultRateToINR: 22.87,
  },
};

export const SUPPORTED_CURRENCY_LIST: CurrencyInfo[] = Object.values(SUPPORTED_CURRENCIES);

export function getCurrencyInfo(currency: string = 'INR'): CurrencyInfo {
  const upper = currency.toUpperCase();
  if (SUPPORTED_CURRENCIES[upper]) {
    return SUPPORTED_CURRENCIES[upper];
  }
  return {
    code: upper,
    symbol: upper,
    name: upper,
    minorDecimals: 2,
    defaultRateToINR: 1,
  };
}

/**
 * Convert a major-unit amount (e.g. 9000.50 INR) to integer minor units (e.g. 900050 paise).
 */
export function toMinorUnits(amount: number, currency: string = 'INR'): number {
  if (!Number.isFinite(amount)) {
    throw new Error(`Invalid amount: ${amount}`);
  }
  const { minorDecimals } = getCurrencyInfo(currency);
  const factor = 10 ** minorDecimals;
  return Math.round(amount * factor);
}

/**
 * Convert integer minor units (e.g. 900050 paise) to major-unit number (e.g. 9000.5).
 */
export function fromMinorUnits(minor: number, currency: string = 'INR'): number {
  if (!Number.isFinite(minor)) {
    throw new Error(`Invalid minor units: ${minor}`);
  }
  const { minorDecimals } = getCurrencyInfo(currency);
  const factor = 10 ** minorDecimals;
  return minor / factor;
}

/**
 * Format integer minor units into a localized currency string using Intl.NumberFormat.
 */
export function formatMoney(minor: number, currency: string = 'INR'): string {
  const info = getCurrencyInfo(currency);
  const major = fromMinorUnits(minor, info.code);
  const locale = info.code === 'INR' ? 'en-IN' : 'en-US';

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: info.code,
      minimumFractionDigits: info.minorDecimals,
      maximumFractionDigits: info.minorDecimals,
    }).format(major);
  } catch {
    const sign = major < 0 ? '-' : '';
    return `${sign}${info.symbol}${Math.abs(major).toFixed(info.minorDecimals)}`;
  }
}

/**
 * Convert an integer minor-unit amount in `fromCurrency` to integer minor units in `baseCurrency`.
 * Uses `customRate` (1 unit of fromCurrency = rate units of baseCurrency) if provided,
 * otherwise derives the static fallback rate via defaultRateToINR.
 */
export function convertToBaseMinor(
  amountMinor: number,
  fromCurrency: string,
  baseCurrency: string,
  customRate?: number
): { baseAmountMinor: number; rate: number } {
  const fromInfo = getCurrencyInfo(fromCurrency);
  const baseInfo = getCurrencyInfo(baseCurrency);

  if (fromInfo.code === baseInfo.code && customRate === undefined) {
    return {
      baseAmountMinor: Math.round(amountMinor),
      rate: 1,
    };
  }

  let rate: number;
  if (customRate !== undefined) {
    if (!Number.isFinite(customRate) || customRate <= 0) {
      throw new Error(`Invalid custom exchange rate: ${customRate}`);
    }
    rate = customRate;
  } else {
    rate = Number((fromInfo.defaultRateToINR / baseInfo.defaultRateToINR).toFixed(6));
  }

  const fromMajor = amountMinor / 10 ** fromInfo.minorDecimals;
  const baseMajor = fromMajor * rate;
  const baseAmountMinor = Math.round(baseMajor * 10 ** baseInfo.minorDecimals);

  return {
    baseAmountMinor,
    rate,
  };
}
