const fs = require('node:fs');
const path = require('node:path');

function readEnvironmentValue(name) {
  const configured =
    process.env[`EXPO_PUBLIC_${name}`] || process.env[name];
  if (configured) return configured.trim();

  const envPath = path.resolve(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return '';
  const entry = fs
    .readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .find((line) => new RegExp(`^\\s*${name}\\s*=`).test(line));
  if (!entry) return '';
  return entry
    .slice(entry.indexOf('=') + 1)
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2');
}

module.exports = ({ config }) => {
  const googleWebClientId = readEnvironmentValue('GOOGLE_WEB_CLIENT_ID');
  const googleAndroidClientId = readEnvironmentValue('GOOGLE_ANDROID_CLIENT_ID');
  const googleIosClientId = readEnvironmentValue('GOOGLE_IOS_CLIENT_ID');
  return {
    ...config,
    ios: {
      ...config.ios,
      infoPlist: {
        ...config.ios?.infoPlist,
        // UPI apps the Cashfree checkout may look for on iPhone (list from Cashfree's docs).
        LSApplicationQueriesSchemes: [
          ...(config.ios?.infoPlist?.LSApplicationQueriesSchemes ?? []),
          'amazonpay', 'upi', 'credpay', 'bhim', 'paytmmp', 'phonepe', 'tez', 'navipay', 'mobikwik',
          'myairtel', 'popclubapp', 'super', 'kiwi', 'simplypayupi', 'whatsapp',
        ],
      },
    },
    extra: {
      ...config.extra,
      googleWebClientId,
      googleAndroidClientId,
      googleIosClientId,
    },
    plugins: [...(config.plugins ?? []), 'expo-web-browser', 'expo-secure-store'],
  };
};
