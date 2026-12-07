'use strict';

// Sends the digest to the owner's Gmail through Gmail SMTP.
// Needs GMAIL_USER, GMAIL_APP_PASSWORD and MAIL_TO in the environment.
// Gmail app passwords require 2-Step Verification on the account.

async function sendDigest({ subject, text, markdown, to }) {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  const recipient = to || process.env.MAIL_TO;

  if (!user || !pass || !recipient) {
    return { sent: false, reason: 'missing GMAIL_USER / GMAIL_APP_PASSWORD / MAIL_TO' };
  }

  let nodemailer;
  try {
    // Optional at runtime so a local dry run never needs node_modules.
    nodemailer = require('nodemailer');
  } catch {
    return { sent: false, reason: 'nodemailer is not installed (run: npm install)' };
  }

  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass },
  });

  const html = `<div style="font-family:system-ui,Segoe UI,Arial;direction:rtl;text-align:right;white-space:pre-wrap">${escapeHtml(markdown)}</div>`;

  const info = await transport.sendMail({
    from: `JobHunter <${user}>`,
    to: recipient,
    subject,
    text,
    html,
  });

  return { sent: true, messageId: info.messageId, to: recipient };
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

module.exports = { sendDigest };
