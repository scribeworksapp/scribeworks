// The mock-up's P9 names WhatsApp as the sharing app.
export async function getShareReferrer() {
  return { packageName: 'com.whatsapp', appLabel: 'WhatsApp' };
}
