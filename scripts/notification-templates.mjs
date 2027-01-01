export const SITE_URL = 'https://mavisminiatures.github.io';

function greeting(recipientProfile) {
  const name = String(recipientProfile?.username ?? '').trim() || 'Adventurer';
  return `Hi ${name},`;
}

function optionalLine(label, value) {
  const clean = String(value ?? '').trim();
  return clean ? `\n${label}: ${clean}` : '';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderEmailHtml({
  title,
  greetingLine,
  bodyLines = [],
  listItems = [],
  details = [],
  ctaLabel,
  ctaUrl,
}) {
  const bodyHtml = bodyLines
    .map(
      (line) =>
        `<p style="margin:0 0 12px;font-size:16px;line-height:1.5;color:#241c15;">${escapeHtml(line)}</p>`
    )
    .join('');

  const listHtml =
    Array.isArray(listItems) && listItems.length > 0
      ? `<ul style="margin:0 0 14px;padding:10px 16px 10px 30px;background:#faf5ea;border:1px solid #cbb799;border-radius:3px;color:#241c15;font-size:15px;line-height:1.55;">` +
        listItems.map((item) => `<li style="margin:2px 0;">${escapeHtml(item)}</li>`).join('') +
        `</ul>`
      : '';

  const detailItems = details
    .filter((entry) => entry && String(entry.value ?? '').trim())
    .map(
      (entry) =>
        `<tr>` +
        `<td style="padding:4px 10px 4px 0;font-size:14px;font-weight:700;color:#7a200d;vertical-align:top;white-space:nowrap;">${escapeHtml(entry.label)}:</td>` +
        `<td style="padding:4px 0;font-size:14px;color:#241c15;vertical-align:top;">${escapeHtml(entry.value)}</td>` +
        `</tr>`
    )
    .join('');

  const detailsBlock = detailItems
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 16px;padding:10px 14px;background:#faf5ea;border:1px solid #cbb799;border-radius:3px;">${detailItems}</table>`
    : '';

  const safeUrl = String(ctaUrl ?? '').trim() || `${SITE_URL}/`;
  const ctaBlock = ctaLabel
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 14px;">` +
      `<tr>` +
      `<td style="background:#7a0505;border:1px solid #4f0404;border-radius:3px;">` +
      `<a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:10px 20px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:14px;font-weight:700;color:#f8dcc3;text-decoration:none;">${escapeHtml(ctaLabel)}</a>` +
      `</td>` +
      `</tr>` +
      `</table>` +
      `<p style="margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:12px;line-height:1.45;color:#625344;word-break:break-all;">Or open: <a href="${escapeHtml(safeUrl)}" style="color:#922610;">${escapeHtml(safeUrl)}</a></p>`
    : '';

  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>',
    '<body style="margin:0;padding:0;background:#f6efe0;font-family:Georgia,Times New Roman,serif;color:#241c15;">',
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f6efe0;padding:24px 12px;">',
    '<tr><td align="center">',
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;background:#fdf1dc;border:1px solid #cbb799;border-top:5px solid #7a200d;border-bottom:5px solid #7a200d;box-shadow:0 4px 14px rgba(134,116,83,0.28);">',
    '<tr><td style="height:4px;background:#e69a28;font-size:0;line-height:0;">&nbsp;</td></tr>',
    `<tr><td style="padding:0;background:#7a200d;text-align:center;"><a href="${SITE_URL}/" style="display:block;text-decoration:none;"><img src="${SITE_URL}/brand/email-banner.png" alt="Mavis&#39; Miniatures &mdash; Tabletop Miniature Compendium" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0;color:#fdf1dc;font-family:Georgia,Times New Roman,serif;font-size:18px;font-weight:700;" /></a></td></tr>`,
    '<tr><td style="padding:22px 26px 24px;">',
    `<p style="margin:0 0 6px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#625344;">Mavis&#39; Miniatures</p>`,
    `<h1 style="margin:0 0 12px;font-family:Georgia,Times New Roman,serif;font-size:22px;line-height:1.25;color:#7a200d;">${escapeHtml(title)}</h1>`,
    '<div style="height:2px;background:#922610;margin:0 0 16px;font-size:0;line-height:0;">&nbsp;</div>',
    `<p style="margin:0 0 12px;font-size:16px;line-height:1.5;color:#241c15;">${escapeHtml(greetingLine)}</p>`,
    bodyHtml,
    listHtml,
    detailsBlock,
    ctaBlock,
    '</td></tr>',
    '<tr><td style="padding:12px 26px;background:#faf5ea;border-top:1px solid #cbb799;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:12px;color:#625344;">',
    `Mavis&#39; Miniatures &mdash; Collaborative D&amp;D Miniature Compendium`,
    '</td></tr>',
    '<tr><td style="height:4px;background:#e69a28;font-size:0;line-height:0;">&nbsp;</td></tr>',
    '</table>',
    '</td></tr>',
    '</table>',
    '</body>',
    '</html>',
  ].join('\n');
}

export const NOTIFICATION_TEMPLATES = {
  borrow_requested({ payload, recipientProfile }) {
    const borrowerName = payload.borrower_name || 'A friend';
    const greet = greeting(recipientProfile);
    const url = `${SITE_URL}/?modal=loans&tab=incoming`;
    const batchItems = Array.isArray(payload.items)
      ? payload.items.filter((entry) => entry && String(entry.miniature_name ?? '').trim())
      : [];

    if (batchItems.length > 1) {
      const totalUnits = batchItems.reduce(
        (sum, entry) => sum + Math.max(1, Number.parseInt(entry.quantity, 10) || 1),
        0
      );
      const listItems = batchItems.map(
        (entry) =>
          `${entry.miniature_name} (qty: ${Math.max(1, Number.parseInt(entry.quantity, 10) || 1)})`
      );
      const bodyLine = `${borrowerName} requested to borrow ${batchItems.length} miniatures (${totalUnits} total):`;
      const bulletsText = listItems.map((line) => `- ${line}`).join('\n');
      const optionalText = `${optionalLine('Needed by', payload.needed_by)}${optionalLine('Note', payload.note)}`;

      return {
        subject: `Borrow request for ${batchItems.length} miniatures from ${borrowerName}`,
        text: [
          greet,
          '',
          bodyLine,
          bulletsText,
          ...(optionalText ? [optionalText.trimStart()] : []),
          '',
          'Review incoming requests:',
          url,
        ].join('\n'),
        html: renderEmailHtml({
          title: `Borrow Request (${batchItems.length} Miniatures)`,
          greetingLine: greet,
          bodyLines: [bodyLine],
          listItems,
          details: [
            { label: 'Needed by', value: payload.needed_by },
            { label: 'Note', value: payload.note },
          ],
          ctaLabel: 'Review Incoming Requests',
          ctaUrl: url,
        }),
      };
    }

    const firstItem = batchItems[0] || null;
    const miniName = firstItem?.miniature_name || payload.miniature_name || 'your miniature';
    const qty = firstItem
      ? Math.max(1, Number.parseInt(firstItem.quantity, 10) || 1)
      : (payload.quantity ?? 1);
    const bodyLine = `${borrowerName} requested to borrow ${miniName} (qty: ${qty}).`;

    return {
      subject: `Borrow request for ${miniName}`,
      text: [
        greet,
        '',
        `${bodyLine}${optionalLine('Needed by', payload.needed_by)}${optionalLine('Note', payload.note)}`,
        '',
        'Review incoming requests:',
        url,
      ].join('\n'),
      html: renderEmailHtml({
        title: `Borrow Request: ${miniName}`,
        greetingLine: greet,
        bodyLines: [bodyLine],
        details: [
          { label: 'Quantity', value: String(qty) },
          { label: 'Needed by', value: payload.needed_by },
          { label: 'Note', value: payload.note },
        ],
        ctaLabel: 'Review Incoming Requests',
        ctaUrl: url,
      }),
    };
  },

  borrow_approved({ payload, recipientProfile }) {
    const miniName = payload.miniature_name || 'miniature';
    const ownerName = payload.owner_name || 'the owner';
    const qty = payload.quantity ?? 1;
    const greet = greeting(recipientProfile);
    const url = `${SITE_URL}/?modal=loans&tab=mine`;
    const bodyLine = `Your request to borrow ${miniName} (qty: ${qty}) from ${ownerName} was approved!`;

    return {
      subject: `Borrow request approved: ${miniName}`,
      text: [greet, '', bodyLine, '', 'View your borrows:', url].join('\n'),
      html: renderEmailHtml({
        title: `Request Approved: ${miniName}`,
        greetingLine: greet,
        bodyLines: [bodyLine],
        ctaLabel: 'View My Borrows',
        ctaUrl: url,
      }),
    };
  },

  borrow_declined({ payload, recipientProfile }) {
    const miniName = payload.miniature_name || 'miniature';
    const ownerName = payload.owner_name || 'the owner';
    const qty = payload.quantity ?? 1;
    const greet = greeting(recipientProfile);
    const url = `${SITE_URL}/`;
    const bodyLine = `Your request to borrow ${miniName} (qty: ${qty}) from ${ownerName} was declined.`;

    return {
      subject: `Borrow request declined: ${miniName}`,
      text: [greet, '', bodyLine, '', 'Browse the compendium:', url].join('\n'),
      html: renderEmailHtml({
        title: `Request Declined: ${miniName}`,
        greetingLine: greet,
        bodyLines: [bodyLine],
        ctaLabel: 'Browse the Compendium',
        ctaUrl: url,
      }),
    };
  },

  borrow_returned({ payload, recipientProfile }) {
    const miniName = payload.miniature_name || 'miniature';
    const qty = payload.quantity ?? 1;
    const greet = greeting(recipientProfile);
    const url = `${SITE_URL}/?modal=loans&tab=mine`;
    const bodyLine = `${miniName} (qty: ${qty}) has been marked as returned.`;

    return {
      subject: `Miniature marked returned: ${miniName}`,
      text: [greet, '', bodyLine, '', 'View your borrows:', url].join('\n'),
      html: renderEmailHtml({
        title: `Marked Returned: ${miniName}`,
        greetingLine: greet,
        bodyLines: [bodyLine],
        ctaLabel: 'View My Borrows',
        ctaUrl: url,
      }),
    };
  },

  account_approved({ recipientProfile }) {
    const greet = greeting(recipientProfile);
    const url = `${SITE_URL}/`;
    const bodyLine =
      "An admin approved your Mavis' Miniatures account. You can now add miniatures and send borrow requests.";

    return {
      subject: "Your Mavis' Miniatures contributor access is approved!",
      text: [greet, '', bodyLine, '', 'Open the compendium:', url].join('\n'),
      html: renderEmailHtml({
        title: 'Contributor Access Approved',
        greetingLine: greet,
        bodyLines: [bodyLine],
        ctaLabel: 'Open the Compendium',
        ctaUrl: url,
      }),
    };
  },

  admin_approval_request({ payload, recipientProfile }) {
    const applicantName = payload.applicant_name || 'A new user';
    const applicantEmail = payload.applicant_email ? ` (${payload.applicant_email})` : '';
    const greet = greeting(recipientProfile);
    const url = `${SITE_URL}/?modal=users`;
    const bodyLine = `${applicantName}${applicantEmail} confirmed their email and is waiting for contributor approval.`;

    return {
      subject: `New contributor awaiting approval: ${applicantName}`,
      text: [greet, '', bodyLine, '', 'Review contributors:', url].join('\n'),
      html: renderEmailHtml({
        title: 'New Contributor Awaiting Approval',
        greetingLine: greet,
        bodyLines: [bodyLine],
        ctaLabel: 'Review Contributors',
        ctaUrl: url,
      }),
    };
  },

  feedback_submitted({ payload, recipientProfile }) {
    const categoryLabel = payload.category === 'bug' ? 'Bug Report' : 'Feature Request';
    const title = String(payload.title ?? '').trim() || 'Untitled feedback';
    const authorName = String(payload.author_name ?? '').trim() || 'A contributor';
    const description = String(payload.description ?? '').trim();
    const pageUrl = String(payload.page_url ?? '').trim();
    const imageUrl = String(payload.image_url ?? '').trim();
    const greet = greeting(recipientProfile);
    const url = `${SITE_URL}/?modal=faq&tab=feedback`;
    const introLine = `${authorName} submitted a new ${categoryLabel.toLowerCase()}:`;
    const descLines = description ? description.split(/\r?\n/).filter((line) => line.trim()) : [];

    return {
      subject: `[${categoryLabel}] ${title}`,
      text: [
        greet,
        '',
        introLine,
        `Type: ${categoryLabel}`,
        `Title: ${title}`,
        ...(pageUrl ? [`Page: ${pageUrl}`] : []),
        ...(imageUrl ? [`Screenshot: ${imageUrl}`] : []),
        ...(description ? ['', description] : []),
        '',
        'Open Feedback & FAQ:',
        url,
      ].join('\n'),
      html: renderEmailHtml({
        title: `[${categoryLabel}] ${title}`,
        greetingLine: greet,
        bodyLines: [introLine, ...descLines],
        details: [
          { label: 'Submitted by', value: authorName },
          { label: 'Type', value: categoryLabel },
          { label: 'Page', value: pageUrl },
          { label: 'Screenshot', value: imageUrl },
        ],
        ctaLabel: 'Open Feedback & FAQ',
        ctaUrl: url,
      }),
    };
  },
};

export function renderNotificationEmail(item, recipientProfile) {
  const payload =
    item && typeof item.payload === 'object' && item.payload !== null ? item.payload : {};
  const templateFn = NOTIFICATION_TEMPLATES[item?.event_type];

  if (typeof templateFn === 'function') {
    return templateFn({ item, payload, recipientProfile });
  }

  const subject = String(item?.subject ?? '').trim() || "Mavis' Miniatures Notice";
  const text = String(item?.body_text ?? '').trim();
  return {
    subject,
    text,
    html: renderEmailHtml({
      title: subject,
      greetingLine: greeting(recipientProfile),
      bodyLines: text ? text.split(/\r?\n/).filter((line) => line.trim()) : [],
      ctaLabel: 'Open the Compendium',
      ctaUrl: `${SITE_URL}/`,
    }),
  };
}
