# Premium Legal Tools

The MSME calculator is the first premium tool. Each invoice dated on or before the calculation date uses one prepaid entry when a user confirms a new run. The user can view and export the result from the current workspace without spending additional entries. The displayed standard price is ₹5 per entry. A manual grant can use a different price for a negotiated pack, with the payment recorded in paise.

The pilot uses manually issued access keys and prepaid entries. It has no checkout, automatic renewal or payment processing. The operator sets the last active date in India and can renew or revoke an account. Grant IDs are unique so an operator cannot credit the same payment reference twice.

## Data and calculation

The app opens with an empty matter, a calculation date in the India timezone and a 15-day default credit period. Users can set invoice terms together, including per-invoice periods of 15–45 days, or specify an interest start date. The invoice date acts as the base for credit days, so use the specific-date option when acceptance or the agreed due date requires a different start. Enter the RBI bank rate effective on or before the first interest day and any subsequent changes that apply, using the [RBI's guidance on rate sources](https://www.rbi.org.in/SCRIPTs/bs_viewcontent.aspx?Id=624).

The tool reuses the original calculator’s formula, with three times the RBI bank rate and an actual/365 fractional-month exponent for each rate period. Receipts apply oldest eligible invoice principal first. Excel includes the underlying rate periods and receipt allocations, and the PDF annexure is available through the browser print dialog. See [sections 15–16 of the MSMED Act](https://www.indiacode.nic.in/bitstream/123456789/5872/1/a2006-27.pdf#page=9).

Drafts are stored in the current browser, scoped to the access account. The workspace accepts the previous calculator’s JSON backup and CSV format. The server receives a sign-in key, an account ID, an opaque run ID and the number of entries, depending on the endpoint. It does not receive calculation inputs or report contents. The app enforces usage on the hosted workflow. A browser-based calculator and its public source code can be run outside that workflow.

## Activate on Cloudflare Pages

1. Create an isolated D1 database for preview and another for production. Bind the appropriate database as `LEGAL_DB` in each Pages environment. The public catalog works without a binding and the calculator remains locked.
2. Run the migration with Wrangler from the repository root. Supply the actual database name or ID in place of `DATABASE`. Use `--local` for development and `--remote` for the intended Cloudflare database.

   ```sh
   npx wrangler@4 d1 execute DATABASE --remote --file=migrations/0001_legal_access.sql
   ```

3. Set [Pages Functions to fail closed](https://developers.cloudflare.com/pages/functions/routing/#fail-open--closed) and redeploy. Only Legal Tools API calls and the premium workspace invoke Functions.
4. Issue an account with an explicit access end date and a credit grant once payment is confirmed. Generate the temporary SQL outside the repository. The access key is printed once, is stored as a hash on the service, and should be given privately to the customer. Replace the example values with the actual terms.

   ```sh
   node scripts/legal-credits.mjs create 2027-12-31 /tmp/legal-account.sql
   npx wrangler@4 d1 execute DATABASE --remote --file=/tmp/legal-account.sql
   node scripts/legal-credits.mjs grant ACCOUNT_ID payment-ref 50 25000 /tmp/legal-grant.sql
   npx wrangler@4 d1 execute DATABASE --remote --file=/tmp/legal-grant.sql
   ```

Use `node scripts/legal-credits.mjs` to see the renew and revoke commands. Apply the generated SQL to the same database. Renewing extends access to the existing balance. Grants and usage can be reconciled through `legal_credit_grants`, `legal_usage` and `legal_balances`.

## Test the full flow locally

From the repository root, build the app and use a scratch D1 configuration that binds a local database as `LEGAL_DB`. Use the same database when applying the migration and generating test account and grant records. [Cloudflare’s local development instructions](https://developers.cloudflare.com/d1/best-practices/local-development/) show the required D1 configuration. No remote database is needed.

```sh
npm test
npm run build
npx wrangler@4 pages dev dist --d1 LEGAL_DB=LOCAL_DATABASE_ID
```
