/**
 * SchoolSoul OS — V25.0 Honest External Integration Provider Registry
 * Strictly distinguishes:
 *   NOT_CONFIGURED | CONFIGURED_NOT_VERIFIED | SANDBOX_VERIFIED | LIVE_VERIFIED | FAILED_OR_SUSPENDED
 * Never reports LIVE_VERIFIED without real live provider confirmation.
 */

export type ProviderVerificationState =
  | 'NOT_CONFIGURED'
  | 'CONFIGURED_NOT_VERIFIED'
  | 'SANDBOX_VERIFIED'
  | 'LIVE_VERIFIED'
  | 'FAILED_OR_SUSPENDED';

export interface ProviderStatusEntry {
  id: string;
  name: string;
  category: 'PAYMENT' | 'COMMUNICATION' | 'REPORTING';
  state: ProviderVerificationState;
  configuredEnvKeysPresent: boolean;
  sandboxFlag: boolean;
  liveConfirmationPresent: boolean;
  notes: string;
}

function hasAll(...keys: string[]): boolean {
  return keys.every((k) => Boolean(process.env[k] && String(process.env[k]).trim().length > 0));
}

export function getExternalProviderStatuses(): {
  evaluatedAt: string;
  liveSettlementEnabled: boolean;
  providers: ProviderStatusEntry[];
} {
  const mtnCfg = hasAll('MTN_MOMO_API_USER', 'MTN_MOMO_API_KEY', 'MTN_MOMO_SUBSCRIPTION_KEY');
  const airtelCfg =
    hasAll('AIRTEL_MONEY_CLIENT_ID', 'AIRTEL_MONEY_CLIENT_SECRET') ||
    hasAll('AIRTEL_CLIENT_ID', 'AIRTEL_CLIENT_SECRET');
  const pesapalCfg = hasAll('PESAPAL_CONSUMER_KEY', 'PESAPAL_CONSUMER_SECRET');
  const bankCfg = hasAll('BANK_GATEWAY_API_URL', 'BANK_GATEWAY_API_KEY');
  const smsCfg =
    hasAll('SMS_PROVIDER_API_KEY', 'SMS_SENDER_ID') ||
    hasAll('AT_API_KEY', 'AT_USERNAME') ||
    hasAll('AFRICASTALKING_API_KEY', 'AFRICASTALKING_USERNAME');
  const waCfg = hasAll('WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID');
  const ussdCfg = hasAll('USSD_GATEWAY_SECRET');
  const emailCfg =
    hasAll('RESEND_API_KEY') ||
    hasAll('SMTP_HOST', 'SMTP_USER', 'SMTP_PASS') ||
    hasAll('SENDGRID_API_KEY');
  const natCfg = hasAll('NATIONAL_EMIS_API_URL', 'NATIONAL_EMIS_API_KEY') || hasAll('UNEB_API_KEY');

  const isSandbox = (...envKeys: string[]): boolean => {
    for (const k of envKeys) {
      const v = String(process.env[k] || '').trim().toLowerCase();
      if (v === 'production') return false;
      if (v === 'sandbox') return true;
    }
    return true;
  };

  const classify = (cfg: boolean, ...sandboxEnvs: string[]): ProviderVerificationState => {
    if (!cfg) return 'NOT_CONFIGURED';
    if (sandboxEnvs.length > 0 && isSandbox(...sandboxEnvs)) {
      return 'CONFIGURED_NOT_VERIFIED';
    }
    return 'CONFIGURED_NOT_VERIFIED';
  };

  return {
    evaluatedAt: new Date().toISOString(),
    liveSettlementEnabled: false,
    providers: [
      {
        id: 'MTN_MOMO',
        name: 'MTN Mobile Money (Uganda / East Africa)',
        category: 'PAYMENT',
        state: classify(mtnCfg, 'MTN_MOMO_ENVIRONMENT', 'MTN_MOMO_ENV'),
        configuredEnvKeysPresent: mtnCfg,
        sandboxFlag: isSandbox('MTN_MOMO_ENVIRONMENT', 'MTN_MOMO_ENV'),
        liveConfirmationPresent: false,
        notes: mtnCfg ? 'Credentials present; real gateway verification required before SANDBOX_VERIFIED/LIVE_VERIFIED.' : 'Configure MTN_MOMO_API_USER, MTN_MOMO_API_KEY, MTN_MOMO_SUBSCRIPTION_KEY.',
      },
      {
        id: 'AIRTEL_MONEY',
        name: 'Airtel Money',
        category: 'PAYMENT',
        state: classify(airtelCfg, 'AIRTEL_MONEY_ENVIRONMENT', 'AIRTEL_MONEY_ENV'),
        configuredEnvKeysPresent: airtelCfg,
        sandboxFlag: isSandbox('AIRTEL_MONEY_ENVIRONMENT', 'AIRTEL_MONEY_ENV'),
        liveConfirmationPresent: false,
        notes: airtelCfg ? 'Credentials present; real gateway verification pending.' : 'Configure AIRTEL_MONEY_CLIENT_ID and AIRTEL_MONEY_CLIENT_SECRET.',
      },
      {
        id: 'PESAPAL',
        name: 'Pesapal (Cards & Mobile Money)',
        category: 'PAYMENT',
        state: classify(pesapalCfg, 'PESAPAL_ENVIRONMENT', 'PESAPAL_ENV'),
        configuredEnvKeysPresent: pesapalCfg,
        sandboxFlag: isSandbox('PESAPAL_ENVIRONMENT', 'PESAPAL_ENV'),
        liveConfirmationPresent: false,
        notes: pesapalCfg ? 'Credentials present; IPN webhook confirmation pending.' : 'Configure PESAPAL_CONSUMER_KEY and PESAPAL_CONSUMER_SECRET.',
      },
      {
        id: 'BANK_TRANSFER',
        name: 'Bank Payment & Reconciliation Channel',
        category: 'PAYMENT',
        state: classify(bankCfg),
        configuredEnvKeysPresent: bankCfg,
        sandboxFlag: true,
        liveConfirmationPresent: false,
        notes: bankCfg ? 'Bank endpoint configured; reconciliation handshake pending.' : 'Configure BANK_GATEWAY_API_URL and BANK_GATEWAY_API_KEY.',
      },
      {
        id: 'SMS_PROVIDER',
        name: 'SMS Gateway (Bulk / Basic Phone Alerts)',
        category: 'COMMUNICATION',
        state: classify(smsCfg),
        configuredEnvKeysPresent: smsCfg,
        sandboxFlag: true,
        liveConfirmationPresent: false,
        notes: smsCfg ? 'SMS keys present; live delivery not yet confirmed.' : 'Not active. Configure SMS_PROVIDER_API_KEY & SMS_SENDER_ID (or AFRICASTALKING_API_KEY & AFRICASTALKING_USERNAME).',
      },
      {
        id: 'WHATSAPP_BUSINESS',
        name: 'WhatsApp Business API',
        category: 'COMMUNICATION',
        state: classify(waCfg),
        configuredEnvKeysPresent: waCfg,
        sandboxFlag: true,
        liveConfirmationPresent: false,
        notes: waCfg ? 'WhatsApp token present; webhook verification pending.' : 'Not active. Configure WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID.',
      },
      {
        id: 'USSD_GATEWAY',
        name: 'USSD Gateway (Basic Feature Phones)',
        category: 'COMMUNICATION',
        state: classify(ussdCfg),
        configuredEnvKeysPresent: ussdCfg,
        sandboxFlag: true,
        liveConfirmationPresent: false,
        notes: ussdCfg ? 'USSD secret present; telco shortcode binding pending.' : 'Session menu API ready at /api/v25/ussd/session; configure USSD_GATEWAY_SECRET to bind a telco gateway.',
      },
      {
        id: 'EMAIL_PROVIDER',
        name: 'Email / SMTP Provider',
        category: 'COMMUNICATION',
        state: classify(emailCfg),
        configuredEnvKeysPresent: emailCfg,
        sandboxFlag: true,
        liveConfirmationPresent: false,
        notes: emailCfg ? 'Email credentials present; test send pending.' : 'Not active. Configure SMTP_* or SENDGRID_API_KEY.',
      },
      {
        id: 'NATIONAL_EDUCATION_REPORTING',
        name: 'National Education Reporting Interface (EMIS / Authorities)',
        category: 'REPORTING',
        state: classify(natCfg),
        configuredEnvKeysPresent: natCfg,
        sandboxFlag: true,
        liveConfirmationPresent: false,
        notes: natCfg ? 'Endpoint configured; official schema handshake pending.' : 'Not active. Configure NATIONAL_EMIS_API_URL and NATIONAL_EMIS_API_KEY.',
      },
    ],
  };
}
