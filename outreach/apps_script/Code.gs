/**
 * Outreach sender: a web app that sends ONE plain-text email per call from the Gmail
 * account that deploys it, with the video and CV attached from Drive.
 *
 * Deploy as: Execute as "Me", Who has access "Anyone".
 * Script properties (Project Settings > Script properties):
 *   SECRET          32+ random characters; must equal SHARED_SECRET in your .env
 *   VIDEO_FILE_ID   Drive file id of the mp4
 *   CV_FILE_ID      Drive file id of the PDF
 *
 * Every call must carry the secret. Without it nothing is read or sent.
 * Server-side backstops (outreach.py enforces the same rules first):
 *   at most 50 sends in any rolling 24 hours, at least 120 s between sends, plain text only.
 */

var MAX_PER_DAY = 50;
var DAY_MS = 24 * 60 * 60 * 1000;
var MIN_GAP_MS = 120 * 1000;
var MAX_READ = 4 * 1024 * 1024;
var MAX_VIDEO_BYTES = 10 * 1024 * 1024;
var LABEL = 'outreach';

function doGet() {
  return json_({ ok: false, error: 'POST only' });
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, sent: false, error: 'bad request body' });
  }
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('SECRET');
  if (!secret || secret.length < 32) {
    return json_({ ok: false, sent: false, error: 'SECRET script property is missing or shorter than 32 characters' });
  }
  if (!safeEqual_(String(req.secret || ''), secret)) {
    return json_({ ok: false, sent: false, error: 'unauthorized' });
  }
  try {
    switch (req.action) {
      case 'ping': return json_(ping_(props));
      case 'send': return json_(send_(req, props));
      case 'scan': return json_(scan_(req));
      case 'asset_info': return json_(assetInfo_(req, props));
      case 'asset_read': return json_(assetRead_(req, props));
      default: return json_({ ok: false, sent: false, error: 'unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, sent: req.action === 'send' ? 'unknown' : false, error: String(err && err.message || err) });
  }
}

function ping_(props) {
  return {
    ok: true,
    account: Session.getEffectiveUser().getEmail(),
    remainingQuota: MailApp.getRemainingDailyQuota(),
    videoIdSet: !!props.getProperty('VIDEO_FILE_ID'),
    cvIdSet: !!props.getProperty('CV_FILE_ID')
  };
}

function send_(req, props) {
  var to = String(req.to || '').trim();
  var subject = String(req.subject || '');
  var body = String(req.body || '');
  var name = String(req.name || '');
  if (!/^[^@\s,;<>]+@[^@\s,;<>]+\.[A-Za-z]{2,}$/.test(to)) return { ok: false, sent: false, error: 'invalid recipient' };
  if (!subject || !body || body.length > 20000) return { ok: false, sent: false, error: 'missing subject or body' };
  if (/<\s*\/?\s*(html|body|div|p|br|a|span|table|img)\b/i.test(body)) return { ok: false, sent: false, error: 'HTML is not allowed; plain text only' };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { ok: false, sent: false, error: 'another send is in progress' };
  try {
    var now = Date.now();
    var log = JSON.parse(props.getProperty('SEND_LOG') || '[]').filter(function (t) { return now - t < DAY_MS; });
    if (log.length >= MAX_PER_DAY) return { ok: false, sent: false, error: 'server daily limit reached: 50 sends in the last 24 hours' };
    if (log.length && now - log[log.length - 1] < MIN_GAP_MS) return { ok: false, sent: false, error: 'server gap rule: last send under 120 seconds ago' };
    var quota = MailApp.getRemainingDailyQuota();
    if (quota < 1) return { ok: false, sent: false, error: 'Gmail quota exhausted: remaining daily quota is 0' };

    var video = DriveApp.getFileById(requiredProp_(props, 'VIDEO_FILE_ID'));
    var cv = DriveApp.getFileById(requiredProp_(props, 'CV_FILE_ID'));
    if (video.getSize() >= MAX_VIDEO_BYTES) return { ok: false, sent: false, error: 'video is not under 10 MB' };

    var draft;
    try {
      draft = GmailApp.createDraft(to, subject, body, { name: name, attachments: [video.getBlob(), cv.getBlob()] });
    } catch (err) {
      return { ok: false, sent: false, error: 'could not create draft: ' + String(err && err.message || err) };
    }
    log.push(now);  // counted before sending: a failure mid-send still counts
    props.setProperty('SEND_LOG', JSON.stringify(log));
    var msg;
    try {
      msg = draft.send();
    } catch (err) {
      try { draft.deleteDraft(); } catch (ignored) {}
      return { ok: false, sent: 'unknown', error: 'send failed: ' + String(err && err.message || err) };
    }
    var thread = msg.getThread();
    var labeled = true;
    try { thread.addLabel(label_()); } catch (err) { labeled = false; }
    return { ok: true, sent: true, messageId: msg.getId(), threadId: thread.getId(), labeled: labeled,
             remainingQuota: MailApp.getRemainingDailyQuota() };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Messages since `since` (epoch seconds) that outreach.py needs: replies in threads this
 * script sent, bounces from mailer-daemon/postmaster, and notices from Google about the account.
 */
function scan_(req) {
  var since = Math.max(0, Math.floor(Number(req.since) || 0));
  var me = Session.getEffectiveUser().getEmail().toLowerCase();
  var out = [];
  var seen = {};
  function add(kind, m) {
    var id = m.getId();
    if (seen[id]) return;
    var ts = Math.floor(m.getDate().getTime() / 1000);
    if (ts < since) return;
    var from = m.getFrom();
    if (from.toLowerCase().indexOf(me) !== -1) return;
    seen[id] = true;
    var item = { kind: kind, id: id, from: from, date: ts, subject: m.getSubject(), body: m.getPlainBody().slice(0, 4000) };
    if (kind === 'bounce') item.failed = m.getHeader('X-Failed-Recipients') || '';
    out.push(item);
  }
  var queries = [
    ['bounce', 'from:(mailer-daemon OR postmaster) after:' + since],
    ['reply', 'label:' + LABEL + ' after:' + since],
    ['google', 'from:(no-reply@accounts.google.com OR gmail-noreply@google.com) after:' + since]
  ];
  queries.forEach(function (q) {
    GmailApp.search(q[1], 0, 100).forEach(function (t) {
      t.getMessages().forEach(function (m) { add(q[0], m); });
    });
  });
  return { ok: true, account: me, now: Math.floor(Date.now() / 1000), messages: out };
}

function assetFile_(req, props) {
  var key = req.which === 'video' ? 'VIDEO_FILE_ID' : req.which === 'cv' ? 'CV_FILE_ID' : null;
  if (!key) throw new Error('which must be video or cv');
  try {
    return DriveApp.getFileById(requiredProp_(props, key));
  } catch (err) {
    throw new Error(key + ': file not found or no access (' + String(err && err.message || err) + ')');
  }
}

function assetInfo_(req, props) {
  var f = assetFile_(req, props);
  if (f.isTrashed()) throw new Error(req.which + ' file is in the Drive trash');
  return { ok: true, name: f.getName(), size: f.getSize(), mimeType: f.getMimeType() };
}

function assetRead_(req, props) {
  var offset = Math.max(0, Math.floor(Number(req.offset) || 0));
  var length = Math.min(MAX_READ, Math.max(0, Math.floor(Number(req.length) || 0)));
  var bytes = assetFile_(req, props).getBlob().getBytes();
  return { ok: true, data: Utilities.base64Encode(bytes.slice(offset, offset + length)) };
}

function requiredProp_(props, key) {
  var v = props.getProperty(key);
  if (!v) throw new Error(key + ' script property is not set');
  return v;
}

function label_() {
  return GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
}

function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
