export const generateGoogleSheetsScript = (webhookUrl: string) => `function notifyClockWork() {
  var response = UrlFetchApp.fetch('${webhookUrl}', {
    method: 'post',
    muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) {
    throw new Error('Clock Work webhook failed: ' + response.getResponseCode());
  }
}`;
