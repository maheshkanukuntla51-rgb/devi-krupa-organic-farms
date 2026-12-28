# Complaints and feedback

## Owner Desk

1. Open **Complaints & feedback → New ticket settings**. Choose whether to accept complaints, private feedback, or both. Both switches start off. Save the settings and confirm. Recent changes appear below the switches.
2. Open **Awaiting farm reply** to see new tickets and customer follow-ups. Filter by type, topic or ticket number. Select the same status again to clear that filter. Refresh to check for new messages.
3. Read the conversation. When an order is linked, use **Find order** to open the matching record. For food safety concerns, check the relevant product and batch promptly.
4. Select **Keep in progress**, **Request customer reply** or **Resolve with this message**. Write a message and send it. A resolution needs explicit confirmation. The customer can reopen the conversation.

Sending a reply or marking a ticket resolved does not transfer money, issue credits, alter orders, change stock or arrange replacements. Handle those actions separately. The customer can see every message you send. Keep internal notes out of the conversation.

## My Account

Verified customers can open **Complaints & feedback** to report a problem or leave private feedback. Linking one of the latest 50 orders is optional. Customers can give feedback a rating from one to five. A rating is optional and never contributes to public product reviews. Each ticket has a reference number and a private message history.

Farm replies appear in **My updates** with a link to the conversation. No SMS or email is sent. Customers can reply or reopen a resolved ticket with a follow-up message even when new tickets are paused. They should never include passwords, OTPs, PINs or banking credentials. Drafts are not saved when leaving the page.

## Checks

The ticket and message tables are private. The server checks the signed-in user for every operation. Customers can only attach their own orders and can only read their own tickets. Delivery staff have no ticket access. A retry uses a unique request key to avoid duplicate messages. When a conversation changes before a reply is sent, refresh it and check the latest message before replying.

Run `node scripts/build-store.cjs`, `node tests/private-support.mjs` and `python tests/private-support-browser.py` with PGlite, Playwright and Chromium available. The tests use isolated data. Set `CHROMIUM_PATH` for a local Chromium executable.
