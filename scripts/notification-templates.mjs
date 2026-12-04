export const SITE_URL = 'https://mavisminiatures.github.io';

function greeting(recipientProfile) {
  const name = String(recipientProfile?.username ?? '').trim() || 'Adventurer';
  return `Hi ${name},`;
}

function optionalLine(label, value) {
  const clean = String(value ?? '').trim();
  return clean ? `\n${label}: ${clean}` : '';
}

export const NOTIFICATION_TEMPLATES = {
  borrow_requested({ payload, recipientProfile }) {
    const miniName = payload.miniature_name || 'your miniature';
    const borrowerName = payload.borrower_name || 'A friend';
    const qty = payload.quantity ?? 1;

    return {
      subject: `Borrow request for ${miniName}`,
      text: [
        greeting(recipientProfile),
        '',
        `${borrowerName} requested to borrow ${miniName} (qty: ${qty}).${optionalLine('Needed by', payload.needed_by)}${optionalLine('Note', payload.note)}`,
        '',
        'Review incoming requests:',
        `${SITE_URL}/?modal=loans&tab=incoming`,
      ].join('\n'),
    };
  },

  borrow_approved({ payload, recipientProfile }) {
    const miniName = payload.miniature_name || 'miniature';
    const ownerName = payload.owner_name || 'the owner';
    const qty = payload.quantity ?? 1;

    return {
      subject: `Borrow request approved: ${miniName}`,
      text: [
        greeting(recipientProfile),
        '',
        `Your request to borrow ${miniName} (qty: ${qty}) from ${ownerName} was approved!`,
        '',
        'View your borrows:',
        `${SITE_URL}/?modal=loans&tab=mine`,
      ].join('\n'),
    };
  },

  borrow_declined({ payload, recipientProfile }) {
    const miniName = payload.miniature_name || 'miniature';
    const ownerName = payload.owner_name || 'the owner';
    const qty = payload.quantity ?? 1;

    return {
      subject: `Borrow request declined: ${miniName}`,
      text: [
        greeting(recipientProfile),
        '',
        `Your request to borrow ${miniName} (qty: ${qty}) from ${ownerName} was declined.`,
        '',
        'Browse the compendium:',
        `${SITE_URL}/`,
      ].join('\n'),
    };
  },

  borrow_returned({ payload, recipientProfile }) {
    const miniName = payload.miniature_name || 'miniature';
    const qty = payload.quantity ?? 1;

    return {
      subject: `Miniature marked returned: ${miniName}`,
      text: [
        greeting(recipientProfile),
        '',
        `${miniName} (qty: ${qty}) has been marked as returned.`,
        '',
        'View your borrows:',
        `${SITE_URL}/?modal=loans&tab=mine`,
      ].join('\n'),
    };
  },

  account_approved({ recipientProfile }) {
    return {
      subject: "Your Mavis' Miniatures contributor access is approved!",
      text: [
        greeting(recipientProfile),
        '',
        "An admin approved your Mavis' Miniatures account. You can now add miniatures and send borrow requests.",
        '',
        'Open the compendium:',
        `${SITE_URL}/`,
      ].join('\n'),
    };
  },

  admin_approval_request({ payload, recipientProfile }) {
    const applicantName = payload.applicant_name || 'A new user';
    const applicantEmail = payload.applicant_email
      ? ` (${payload.applicant_email})`
      : '';

    return {
      subject: `New contributor awaiting approval: ${applicantName}`,
      text: [
        greeting(recipientProfile),
        '',
        `${applicantName}${applicantEmail} confirmed their email and is waiting for contributor approval.`,
        '',
        'Review contributors:',
        `${SITE_URL}/?modal=users`,
      ].join('\n'),
    };
  },

  site_update({ item, recipientProfile }) {
    const subject =
      String(item?.subject ?? '').trim() || "Mavis' Miniatures Update";
    const body = String(item?.body_text ?? '').trim();

    return {
      subject,
      text: [
        greeting(recipientProfile),
        '',
        body,
        '',
        'Open the compendium:',
        `${SITE_URL}/`,
      ].join('\n'),
    };
  },
};

export function renderNotificationEmail(item, recipientProfile) {
  const payload =
    item && typeof item.payload === 'object' && item.payload !== null
      ? item.payload
      : {};
  const templateFn = NOTIFICATION_TEMPLATES[item?.event_type];

  if (typeof templateFn === 'function') {
    return templateFn({ item, payload, recipientProfile });
  }

  return {
    subject: String(item?.subject ?? '').trim() || "Mavis' Miniatures Notice",
    text: String(item?.body_text ?? '').trim(),
  };
}
