# Paid Services Assessment (ticket #58)

Goal: assess how payments could be added for paid DM sessions, borrow fees, selling miniatures and
sponsored-contest payouts, including transactions between users and a small site commission.

> This is a technical and product assessment, not legal or tax advice. Pricing, regulatory and VAT
> details below must be verified with the provider and an adviser before building anything.

## Recommended approach: Stripe Connect

A marketplace with user-to-user payments and a platform commission is what Stripe Connect is built for.

- **Account type:** Connect *Express* accounts. Stripe hosts onboarding and identity checks (KYC), so the
  site never handles bank details or identity documents.
- **Payment flow:** "destination charges" (or separate charges and transfers) with an
  `application_fee_amount` for the site's commission.
- **Integration points in this project:**
  - Supabase Edge Function `create-checkout` creates a Checkout Session for the buyer.
  - Edge Function `stripe-webhook` verifies the signature and updates the database (order paid, refunded, payout failed).
  - Tables (sketch): `seller_accounts` (user to Stripe account id, onboarding status), `orders`
    (type, buyer, seller, amount, fee, status, related loan/listing/contest id), `order_events`.
  - The client only redirects to Stripe-hosted pages; card data never touches the site.
- **Switzerland:** Stripe and Connect are available in Switzerland, and TWINT can be offered through Stripe.
  Confirm current availability and fees for your country and for your sellers' countries.

## Per-service assessment

| Service | Fit | Complexity | Notes |
| --- | --- | --- | --- |
| Paid DM (game master sessions) | Good | Low | One-time Checkout per booking. Link it to an `lfg` listing. Payout to the DM minus commission. Needs a cancellation and refund policy. |
| Borrow fee | Good | Medium | Charge when the loan request is approved, or on handoff. Optional refundable deposit: card authorisation holds expire after a few days, so for long loans charge the deposit and refund it on return. Link to `loans` status changes. |
| Selling miniatures | Possible | High | Physical goods bring shipping, returns, consumer-protection rules, tax/VAT, customs for cross-border orders, and disputes. Start with local pickup only and a clear "no shipping handled by the site" policy, or skip it at first. |
| Sponsored contest payouts | Risky | High | A sponsor paying into the platform and the platform paying a winner can count as holding or transmitting funds, which may be regulated. Safer options: sponsor pays the winner directly (the site only shows the prize), prize is a non-cash item or gift card, or Connect is configured so funds go sponsor to winner with Stripe as the regulated party. Needs legal review. |

## Things to handle whichever service is built

- **Transactions between users:** buyer pays through Stripe, seller is paid out by Stripe (after a holding period if wanted). Site holds no funds.
- **Commission:** `application_fee_amount` on each charge. Remember that Stripe's own fees are also deducted; decide who bears them.
- **Disputes and refunds:** define a policy, handle `charge.dispute.*` and `charge.refunded` webhooks, and add an admin view of orders.
- **Taxes:** VAT/sales tax on the commission and on sales may apply; check registration thresholds. Stripe Tax can help.
- **Terms and privacy:** marketplace terms of service, seller obligations, updated Disclaimer/FAQ, privacy policy entry for Stripe.
- **Security:** idempotent webhook handling, signature verification, secrets in Edge Function secrets, RLS on `orders` (buyer and seller see their own, admins see all).
- **Moderation and trust:** only approved contributors may sell; add reporting for scams.
- **Hosting:** the static site stays on GitHub Pages; all payment logic runs in Supabase Edge Functions. Supabase free tier pausing (see ticket #12) becomes a real risk once money is involved, so upgrade first.
- **Bilingual UI (EN/DE):** all payment texts, receipts and errors need both languages.

## Suggested phasing

1. **Phase 0:** decide the business model and legal entity; talk to an adviser about VAT and marketplace rules; upgrade Supabase (#12) and the notification pipeline (#4).
2. **Phase 1:** Stripe Connect onboarding for contributors plus **borrow fees** or **paid DM bookings** (simplest, no physical shipping, clear trigger points).
3. **Phase 2:** refundable deposits, order history and admin tools.
4. **Phase 3:** selling miniatures (local pickup first) and, only with legal sign-off, sponsored contest payouts.

## Open questions for the owner

- Which of the four services matters most? (Recommended starting point: borrow fee or paid DM.)
- Is the site run by a registered entity that can accept commission income?
- Target countries and currencies (CHF, EUR)?
- Commission percentage and who pays payment-processing fees?
