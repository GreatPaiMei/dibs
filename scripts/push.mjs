// Wakes the phone. What to show is decided there, so interests and claims never leave it.
import * as webpush from 'web-push';

const { ALERT_KEY, FRESH = '0', MODE = 'check' } = process.env;
const fresh = Number(FRESH) || 0;

if (!ALERT_KEY) {
  console.log('No ALERT_KEY secret yet, so no alert was sent. Turn on alerts in the app to get one.');
  if (MODE === 'test') process.exitCode = 1;
} else if (MODE === 'check' && !fresh) {
  console.log('Nothing new, so no alert was sent.');
} else {
  let failed = 0;
  // Several phones: one key per line.
  for (const line of ALERT_KEY.split(/\s+/).filter(Boolean)) {
    let k;
    try {
      k = JSON.parse(Buffer.from(line, 'base64url').toString('utf8'));
      await webpush.sendNotification(k.subscription, JSON.stringify({ mode: MODE, fresh }), {
        vapidDetails: { subject: k.site, publicKey: k.publicKey, privateKey: k.privateKey },
        TTL: 86400, urgency: 'high',
      });
      console.log('Alert sent.');
    } catch (e) {
      failed++;
      const gone = e.statusCode === 404 || e.statusCode === 410;
      console.error(gone ? 'This phone no longer accepts alerts. Turn alerts on again in the app and replace the ALERT_KEY secret.'
        : e.statusCode ? `The push service refused the alert (${e.statusCode}): ${e.body}`
        : k ? `The alert could not be sent: ${e.message}`
        : 'The ALERT_KEY secret could not be read. Copy it again from the app.');
    }
  }
  if (failed) process.exitCode = 1;
}
