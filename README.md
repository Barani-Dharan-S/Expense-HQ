# Expense HQ

A responsive **React + Vite** personal expense dashboard inspired by Job Hunt HQ.

## Features

- Weekly (Monday–Sunday IST), monthly, last period, all-time and custom date views.
- Gross spending, refunds, net spending, income and transfers distinctly tracked using integer paise.
- Spending by category and merchant/person, daily spending chart, customizable overall and per-category monthly budgets, with remaining balance, 80% warning and over-limit indicators.
- Reviewed transaction email import, manual records, editable categories/notes/payment method, archiving, CSV export, JSON backup/import and print-ready weekly report.
- Fictional demo only in the repository. No actual bank emails, account numbers or credentials are included.

## Run locally

Node.js 22.12+ and npm.

```bash
npm ci
npm run dev
npm test
npm run build
```

## Deploy to GitHub Pages

Create a repository named `expense-hq`, extract the source, and push it to the default `main` branch. The included `.github/workflows/deploy.yml` will test and build the Vite project.

```bash
git init
git add .
git commit -m "Initialize Expense HQ"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/expense-hq.git
git push -u origin main
```

Under repository **Settings → Pages → Source**, choose **GitHub Actions**. Re-run the deployment if Pages was not yet enabled. The deployment result provides the Pages URL. Keep all personal backups and statements out of the repository.

## Gmail refresh

You can reuse the OAuth web client configured for Job Hunt HQ as long as the Gmail API and authorized origin are configured. In Google Cloud, add your banking Gmail account under **Google Auth Platform → Audience → Test users** if your OAuth app is in Testing. Confirm the scope `https://www.googleapis.com/auth/gmail.readonly` is configured. Note that Gmail read-only is a restricted permission to read the mailbox, not just transaction alerts; public multi-user use may require Google verification.

Authorize your exact website origin under the Web OAuth client (for GitHub Pages, `https://YOUR_USERNAME.github.io`; for local Vite, `http://localhost:5173`, and `http://localhost` if applicable). When opening a different hosted domain, add the exact origin shown in the Refresh Gmail dialog, subject to Google's domain requirements. No client secret is needed in the frontend; do not put secrets into source code.

Click **Refresh Gmail**, paste your OAuth client ID, choose your banking mailbox in Google's popup and grant read-only access. The app reads up to 50 recent transaction-related alerts per batch from a 90-day search. Click **Scan next 50 older alerts** to continue reviewing older matches; already imported message IDs are skipped. It recognizes several common INR notification patterns, proposes transaction type/amount/date/merchant/category, and masks account identifiers where detected. Ambiguous amounts, statements, OTP or reminder messages are ignored. Unknown merchants and uncertain categories require review. Receipts or different banks can use unsupported formats; the dashboard is not a verified bank ledger. Compare proposed records against the original alerts and statements.

- Existing exact Gmail message IDs are skipped. Similar amounts/dates/recipients and same reference/account are flagged, not auto-merged. Check duplicates within a review batch too.
- Use **Select all** or **Deselect all** to change the selection of the currently loaded candidates, then individually review any uncertain or duplicate alerts before applying. Review each proposed expense, refund, incoming credit and transfer. Confirm the amount, merchant and date. Credit card bill payments should generally be marked Transfer if purchases are already counted, to avoid double counting.
- The first successful Gmail import replaces fictional demo records; approved data, notes and settings are saved in the browser and synced to private Firebase if enabled. No raw email bodies or access tokens are saved permanently, and there are no automatic background email reads.
- Use **Disconnect** to discard the access token in memory. Revoke access in Google's account settings if desired.

The scanner paces full-message reads below Gmail’s 6,000 quota units/minute/user and handles rate-limit responses with bounded backoff. Full message reads currently cost 60 units each. If Google limits the request, progress shows a pause and the scanner retries safely without asking for a new client ID. An exhausted retry offers a repeat of the same page while preserving prior candidates. A genuine permission denial includes Google’s error reason instead of being mislabeled as quota. See [Gmail quotas](https://developers.google.com/workspace/gmail/api/guides/quotas) and [error handling](https://developers.google.com/workspace/gmail/api/guides/handle-errors).

Official docs: [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes), [OAuth token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model). Live Gmail access requires your own client ID, origin configuration and Google consent; the project's API logic is tested against mocked responses.

## CSV and backups

CSV import expects the header below. Dates are `YYYY-MM-DD`; amounts are positive INR decimals; type is Expense, Refund, Income or Transfer. Category must be a supported name (unknown values become Uncategorized). CSV import appends, so review and remove duplicates before importing the same statement twice.

```csv
date,payee,amount_inr,type,category,account,method,note,reference
2026-01-01,Example Store,125.50,Expense,Shopping,Example card,Credit card,Sample only,
```

Export CSV for the selected period or download the full private JSON backup. Backups can be imported on another browser. GitHub Pages may be publicly accessible; the deployed code contains fictional examples, while imported records are stored on your device and optionally synced to your private Firebase database. Do not put bank data in the repo. Gmail refresh remains on demand.

## Category budgets

Click **Set category budgets** to enter monthly limits for food, groceries, shopping, transport or any other category. Leave a field blank or zero to remove its limit. The budget panel always uses current calendar-month gross spending, even when the transaction report is set to a week or other dates. Click a category card to see current-month expenses in that category. Limits recur monthly and are saved in browser storage, JSON backups and private cloud snapshots if enabled. The overall monthly limit is separate; the app warns when the sum of category limits exceeds it.

## Calculation rules

Gross spending = sum of Expense. Net spending = Gross spending − Refund within selected period. Income and Transfer are tracked separately, not subtracted from spend. Merchant and category charts summarize gross expenses, not net. Refunds from a previous purchase may affect a different period; use the transaction date and reconcile statements. Weekly reporting is Mon–Sun in IST, and the **Print report** button can save a PDF via your browser printer dialog.

## Tests

`npm test` uses Node's built-in runner to verify monetary conversion, dates, totals, CSV, synthetic bank alert parsing, duplicate guard and mocked Gmail calls.


## Optional cloud sync (v2.0)
See [CLOUD-SETUP.md](CLOUD-SETUP.md) for the free, authenticated Firebase setup.
Local-only operation remains available. An enabled cloud account synchronizes
approved local dashboard data, not raw Gmail messages or access tokens.

### Correct already imported HDFC UPI alerts
If an imported merchant contains bank support text or an expense is uncategorized, use **Refresh Gmail → Repair imported transactions**. The repair reads only the exact linked source messages, in up to 50-message batches, using the same authorized mailbox. The HDFC "towards VPA (merchant name)" format is supported, and known merchant types or consistently assigned prior categories are suggested. Review the corrections, choose **Apply selected** or **Apply & Done**, and check **Saved to cloud**. The repair keeps transaction IDs, amount, date, type, note, reference and archive status unchanged, so it cannot duplicate expenses. If the email does not identify the purpose of a payment, the category stays Uncategorized until you choose it. Use a private JSON backup before a large repair.

### Incoming credits and reconciliation
Use **Refresh Gmail → Find credit alerts** to review missed incoming HDFC/UPI/NEFT/IMPS alerts, including the HDFC “has been successfully credited” message with separate Date and Sender fields. A credit that is not an explicit refund is reviewed as Income; card repayments remain Transfer. Review the extracted direction and amount, then Apply & Done. Repeated message IDs cannot create another record.

The reconciliation panel shows the period's recorded debits (gross expenses + outgoing transfers), credits (income + refunds + incoming transfers), and net movement (credits minus debits). Gross spending still excludes transfers and net spending remains gross expenses minus refunds. Tap a debit or credit total to filter the transaction list, whose signed values and subtotal reconcile with the selected view. Older transfer records without known directions are flagged separately; edit their direction after checking the source. These totals do not establish the actual opening or closing bank balance, especially when several bank/card accounts are combined.
