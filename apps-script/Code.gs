/**
 * Super IT World - VM request notification worker.
 *
 * Store these values in Apps Script > Project Settings > Script properties:
 * SUPABASE_FUNCTION_URL = https://olxamdimvhxqjypihhcx.supabase.co/functions/v1/vm-email-queue
 * SUPABASE_PUBLISHABLE_KEY = (the Supabase publishable key supplied in the setup notes)
 * SUPABASE_MAILER_TOKEN = (the private queue token supplied in the setup notes)
 * SITE_BASE_URL = https://superitworld.techitinsights.com
 *
 * Run testSiuVmMailerConnection() once, then installSiuVmEmailTrigger().
 */

function siwProperties_() {
  const p = PropertiesService.getScriptProperties();
  const values = {
    endpoint: p.getProperty("SUPABASE_FUNCTION_URL"),
    apiKey: p.getProperty("SUPABASE_PUBLISHABLE_KEY"),
    token: p.getProperty("SUPABASE_MAILER_TOKEN"),
    site: (p.getProperty("SITE_BASE_URL") || "https://superitworld.techitinsights.com").replace(/\/+$/, "")
  };
  if (!values.endpoint || !values.apiKey || !values.token) {
    throw new Error("Missing Script Properties. Configure SUPABASE_FUNCTION_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_MAILER_TOKEN first.");
  }
  return values;
}

function siwQueueCall_(action, extra) {
  const cfg = siwProperties_();
  const response = UrlFetchApp.fetch(cfg.endpoint, {
    method: "post",
    contentType: "application/json",
    headers: {
      apikey: cfg.apiKey,
      Authorization: "Bearer " + cfg.token
    },
    payload: JSON.stringify(Object.assign({ action: action }, extra || {})),
    muteHttpExceptions: true
  });
  const code = response.getResponseCode();
  const text = response.getContentText();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch (e) {
    throw new Error("Email queue returned invalid JSON (HTTP " + code + ").");
  }
  if (code < 200 || code >= 300) {
    throw new Error(data.error || ("Email queue request failed (HTTP " + code + ")."));
  }
  return data;
}

function siwEscapeHtml_(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
  });
}

function siwButton_(url, label) {
  return '<a href="' + siwEscapeHtml_(url) + '" style="display:inline-block;padding:12px 18px;border-radius:9px;background:#63d9d2;color:#07131a;text-decoration:none;font-weight:700">' + siwEscapeHtml_(label) + '</a>';
}

function siwBuildEmail_(item, recipients, siteBase) {
  const id = encodeURIComponent(item.request_id || "");
  const ownerUrl = siteBase + "/owner.html?tab=requests&request=" + id;
  const dashboardUrl = siteBase + "/dashboard.html";
  const email = siwEscapeHtml_(item.user_email || "Unknown user");
  const created = siwEscapeHtml_(item.request_created_at || item.created_at || "");
  const reason = siwEscapeHtml_(item.rejection_reason || "No reason was provided.");
  const vmName = siwEscapeHtml_(item.sandbox_name || "Your personal VM");

  if (item.event_type === "request_submitted") {
    return {
      to: recipients.join(","),
      subject: "New VM request needs your review | Super IT World",
      text: "A new Virtual Lab VM request has been submitted by " + (item.user_email || "Unknown user") +
        ".\nRequest ID: " + (item.request_id || "") + "\nSubmitted: " + created +
        "\nReview and approve or reject it here: " + ownerUrl,
      html: '<div style="font:15px/1.6 Arial,sans-serif;color:#172033;max-width:620px;margin:auto">' +
        '<h2>New VM request</h2><p>A user has requested a personal Super IT World Virtual Lab machine.</p>' +
        '<p><b>User:</b> ' + email + '<br><b>Submitted:</b> ' + created +
        '<br><b>Request ID:</b> ' + siwEscapeHtml_(item.request_id) + '</p>' +
        '<p>Open the Owner Access dashboard to review the request. The link opens the review page; it does not approve the request by itself.</p>' +
        siwButton_(ownerUrl, "Open VM Requests") + '</div>'
    };
  }

  if (!item.user_email) throw new Error("Requester email is missing for " + item.event_type + ".");
  if (item.event_type === "request_approved") {
    return {
      to: item.user_email,
      subject: "Your Virtual Lab request has been approved",
      text: "Your Super IT World Virtual Lab request has been approved. The system has started VM setup. Open your dashboard to watch progress. If VM capacity is full, the approved request remains queued. Open your dashboard: " + dashboardUrl,
      html: '<div style="font:15px/1.6 Arial,sans-serif;color:#172033;max-width:620px;margin:auto"><h2>Your request is approved</h2>' +
        '<p>Your owner has approved your personal Virtual Lab VM. The system has started VM setup; open your dashboard to watch progress. If VM capacity is full, your approved request remains queued.</p>' +
        siwButton_(dashboardUrl, "Open My Virtual Lab") + '</div>'
    };
  }
  if (item.event_type === "request_rejected") {
    return {
      to: item.user_email,
      subject: "Update on your Virtual Lab VM request",
      text: "Your Super IT World Virtual Lab request was declined. Reason: " + (item.rejection_reason || "No reason was provided.") + "\nOpen your dashboard: " + dashboardUrl,
      html: '<div style="font:15px/1.6 Arial,sans-serif;color:#172033;max-width:620px;margin:auto"><h2>Request update</h2>' +
        '<p>Your Virtual Lab VM request was declined by an owner.</p><p><b>Reason:</b> ' + reason + '</p>' +
        siwButton_(dashboardUrl, "Open My Dashboard") + '</div>'
    };
  }
  if (item.event_type === "vm_ready") {
    return {
      to: item.user_email,
      subject: "Your Super IT World VM is ready",
      text: "Your personal VM is ready: " + (item.sandbox_name || "Virtual Lab VM") + ". Open your dashboard: " + dashboardUrl,
      html: '<div style="font:15px/1.6 Arial,sans-serif;color:#172033;max-width:620px;margin:auto"><h2>Your VM is ready</h2>' +
        '<p>Your personal Linux workspace has finished provisioning: <b>' + vmName + '</b>.</p>' +
        siwButton_(dashboardUrl, "Open My Virtual Lab") + '</div>'
    };
  }
  if (item.event_type === "vm_failed") {
    return {
      to: item.user_email,
      subject: "Your Super IT World VM needs attention",
      text: "We could not complete the provisioning of your personal VM. The owner has been notified. Open your dashboard for the latest status: " + dashboardUrl,
      html: '<div style="font:15px/1.6 Arial,sans-serif;color:#172033;max-width:620px;margin:auto"><h2>VM setup needs attention</h2>' +
        '<p>We could not complete the provisioning of your personal VM. The owner has been notified and can review the issue.</p>' +
        siwButton_(dashboardUrl, "Open My Dashboard") + '</div>'
    };
  }
  throw new Error("Unsupported event type: " + item.event_type);
}

function processSiuVmEmailQueue() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    const cfg = siwProperties_();
    const response = siwQueueCall_("list", { limit: 25 });
    const recipients = (response.recipients || []).filter(function (v) { return !!v; });
    const items = response.items || [];
    let sent = 0;
    let failed = 0;

    items.forEach(function (item) {
      try {
        const message = siwBuildEmail_(item, recipients, cfg.site);
        if (!message.to) throw new Error("No destination email address was resolved.");
        GmailApp.sendEmail(message.to, message.subject, message.text, {
          htmlBody: message.html,
          name: "Super IT World Virtual Lab"
        });
        siwQueueCall_("mark-sent", { id: item.id });
        sent++;
      } catch (err) {
        failed++;
        try {
          siwQueueCall_("mark-failed", {
            id: item.id,
            error: String(err && err.message ? err.message : err).slice(0, 450)
          });
        } catch (markError) {
          console.error("Could not record email failure for " + item.id + ": " + markError);
        }
        console.error("Email queue item " + item.id + " failed: " + err);
      }
    });

    console.log("Super IT World mailer: " + sent + " sent, " + failed + " failed, " + items.length + " inspected.");
  } finally {
    lock.releaseLock();
  }
}

function testSiuVmMailerConnection() {
  const result = siwQueueCall_("health");
  Logger.log(JSON.stringify(result));
  return result;
}

function installSiuVmEmailTrigger() {
  testSiuVmMailerConnection();
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === "processSiuVmEmailQueue") {
      ScriptApp.deleteTrigger(trigger);
    }
  });
  ScriptApp.newTrigger("processSiuVmEmailQueue").timeBased().everyMinutes(1).create();
  processSiuVmEmailQueue();
  Logger.log("Installed the one-minute Super IT World VM notification trigger.");
}
