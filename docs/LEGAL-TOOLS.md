# Premium Legal Tools

The Legal Tools site is in private preview. Standard PDFRivo builds omit its pages and calculator bundle, and the deployed legal endpoints are closed by default. Test locally or use a dedicated preview with Cloudflare Access. Leave the production build and runtime settings unset.

The MSME calculator is the first premium tool. Entering, importing and editing invoices is free. **Get result** shows the total at ₹5 per invoice included through the calculation date, then opens Razorpay’s hosted checkout on confirmation. The app verifies the matching paid link and exact amount server-side before displaying the result. A user can reopen the same paid draft in the same browser and export reports without another charge.

Firms can sign in with a manually issued access key and apply prepaid entries when requesting a result. A manual grant can use a different price for a negotiated pack. The operator sets the last active date in India and can renew or revoke an account. Grant IDs are unique so an operator cannot credit the same payment reference twice.

## Data and calculation

The app opens with an empty matter, a calculation date in the India timezone and a 15-day default credit period. Users can set invoice terms together, including per-invoice periods of 15–45 days, or specify an interest start date. The invoice date acts as the base for credit days, so use the specific-date option when acceptance or the agreed due date requires a different start. Enter the RBI bank rate effective on or before the first interest day and any subsequent changes that apply, using the [RBI's guidance on rate sources](https://www.rbi.org.in/SCRIPTs/bs_viewcontent.aspx?Id=624).

The tool reuses the original calculator’s formula, with three times the RBI bank rate and an actual/365 fractional-month exponent for each rate period. Receipts apply oldest eligible invoice principal first. Excel includes the underlying rate periods and receipt allocations, and the PDF annexure is available through the browser print dialog. See [sections 15–16 of the MSMED Act](https://www.indiacode.nic.in/bitstream/123456789/5872/1/a2006-27.pdf#page=9).

Drafts are stored in the current browser, scoped to the invited account. The workspace accepts the previous calculator’s JSON backup and CSV format. Server requests use invoice counts, account or checkout references and credentials appropriate to the operation. The payment provider receives the amount and payment reference, along with information the payer enters at checkout. Calculation inputs and report contents stay in the browser. The app enforces usage on the hosted workflow. A browser-based calculator and its public source code can be run outside that workflow.

## Configure a private test deployment

1. Use a dedicated preview behind [Cloudflare Access](https://developers.cloudflare.com/pages/configuration/preview-deployments/#customize-preview-deployments-access). Set `PDFRIVO_PRIVATE_LEGAL_PREVIEW=1` at build time and as a runtime binding there. Bind the isolated test database as `LEGAL_DB`. Use [fail-closed Functions](https://developers.cloudflare.com/pages/functions/routing/#fail-open--closed) so the invite check remains effective if the Functions quota is exhausted.
2. Run the migrations in order with Wrangler from the repository root. Skip a migration if that database already has it. Supply the actual database name or ID in place of `DATABASE`. Use `--local` for development and `--remote` for the intended Cloudflare database.

   ```sh
   npx wrangler@4 d1 execute DATABASE --remote --file=migrations/0001_legal_access.sql
   npx wrangler@4 d1 execute DATABASE --remote --file=migrations/0002_legal_checkout.sql
   ```

3. If testing checkout, configure Razorpay test credentials as encrypted variables `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. The integration uses [standard Razorpay Payment Links](https://razorpay.com/docs/api/payments/payment-links/create-standard) and independently fetches the provider’s payment-link status. Checkout works without a separate webhook. The provider redirect signals a return from checkout and does not authorize the result by itself.
4. Create a time-limited invitation and give the access key privately to the tester. For prepaid testing, add a grant. Generate the temporary SQL outside the repository. The access key is printed once and stored as a hash on the service. Replace the example values with the actual terms.

   ```sh
   node scripts/legal-credits.mjs create 2027-12-31 /tmp/legal-account.sql
   npx wrangler@4 d1 execute DATABASE --remote --file=/tmp/legal-account.sql
   node scripts/legal-credits.mjs grant ACCOUNT_ID payment-ref 50 25000 /tmp/legal-grant.sql
   npx wrangler@4 d1 execute DATABASE --remote --file=/tmp/legal-grant.sql
   ```

Use `node scripts/legal-credits.mjs` to see the renew and revoke commands. Apply the generated SQL to the same database. Renewing extends access to the existing balance. Grants and usage can be reconciled through `legal_credit_grants`, `legal_usage` and `legal_balances`.

One-off payments can be reconciled using `legal_checkouts` and the provider link ID. Refunds are managed in the provider account. The calculator requires the original draft and browser storage to reopen a paid result.

## Test the full flow locally

From the repository root, build the app and use a scratch D1 configuration that binds a local database as `LEGAL_DB`. Use the same database when applying the migration and generating test account and grant records. [Cloudflare’s local development instructions](https://developers.cloudflare.com/d1/best-practices/local-development/) show the required D1 configuration. No remote database is needed.

```sh
npm test
PDFRIVO_PRIVATE_LEGAL_PREVIEW=1 npm run build
npx wrangler@4 pages dev dist --binding PDFRIVO_PRIVATE_LEGAL_PREVIEW=1 --d1 LEGAL_DB=LOCAL_DATABASE_ID
```

On PowerShell, set `$env:PDFRIVO_PRIVATE_LEGAL_PREVIEW = '1'` before building and remove it after the private build. Open `/legal-tools/msme/` on the local Pages server and sign in with the invitation.
