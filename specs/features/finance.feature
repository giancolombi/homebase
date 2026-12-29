Feature: Finance — accounts, transactions, Plaid
  The Finance page lists bank accounts (with balances, savings goals, and
  monthly trends) and the family's transactions. Accounts can be linked
  via Plaid (real bank sync) or added manually.

  Background:
    Given the user is signed in and has a family
    And the user is on /finance

  # ---- Accounts ----------------------------------------------------------

  Scenario: Empty state with no accounts
    Then the page shows "No accounts yet" copy and a "Manage Accounts" button

  Scenario: Add a manual account
    When the user opens "Manage Accounts" → "+ Add manual"
    And fills name "Joint Checking", institution "Chase", balance "1500"
    And saves
    Then a row in `bank_accounts` is created with those fields
    And the account appears in the Accounts list with $1,500.00

  Scenario: Toggle the savings-goal field
    When the user clicks the goal pencil on an account
    And enters "10000"
    Then the account row's `savings_goal` is updated server-side

  Scenario: Mark an account as featured
    When the user toggles the star on one account
    Then `is_featured: true` is persisted
    And only one account is featured at a time (UI clears others)

  Scenario: Remove a manual account
    When the user clicks trash on a manual account
    Then `finance.removeAccount` runs
    And the account row + its transactions are CASCADE-deleted

  # ---- Plaid integration -------------------------------------------------

  Scenario: Connect a bank via Plaid
    When the user clicks "Link a bank" in Manage Accounts
    Then `plaid.createLinkToken(familyId)` returns a short-lived token
    And `usePlaidLink` opens the Plaid Link UI
    When the user finishes Plaid Link with a public_token
    Then `POST /api/plaid/exchange` swaps the public_token for an access_token
    And `plaid_items` gets a row with the encrypted access_token
    And `bank_accounts` gets a row per Plaid account
    And the first transactions pull starts, and linking waits for it up to 8 seconds
    And the toast says "Bank connected"

  Scenario: A bank that is still loading its history does not show a sync problem
    Given a bank was just connected and Plaid is still loading its history
    And Plaid sends several "new transactions" notices in the same seconds
    Then only one pull runs for that bank at a time
    And a burst of notices becomes one more pull, not one each
    And a pull that is told the history changed starts again from where it began
    And the bank does not show a sync problem
    And a long history keeps loading after linking has answered

  Scenario: A bank whose last pull failed is tried again after a restart
    Given a bank shows a sync problem
    When the server restarts
    Then that bank is pulled again without anyone pressing refresh

  Scenario: A bank's sync problem is said in plain words
    Given a linked bank whose last pull failed
    When I open Manage Accounts
    Then its row says what happened and what to do, in a full sentence
    And the sentence is not cut off, also on a narrow phone
    And it holds none of Plaid's wording, codes or the request
    And the refresh and unlink buttons are named and at least 44 points tall
    When I press refresh and the pull fails again
    Then the message says why in the same plain words
    And the row shows the new reason without the dialog being reopened

  Scenario: A bank that cannot be connected says why in plain words
    When connecting a bank fails
    Then the message says what happened and what to do, in a full sentence
    And it holds none of Plaid's wording, codes or the request
    And Manage Accounts comes back, ready for another try

  Scenario: A failed pull is logged without secrets
    When a pull from Plaid fails
    Then the log has Plaid's own answer
    And it has neither the Plaid secret nor the bank's access token

  Scenario: Resume Plaid Link after an OAuth bank redirect
    Given the user clicked "Connect a bank" and a link token was issued
    And the bank (an OAuth institution such as Chase) redirected the browser away
    When the bank sends the browser back with `?oauth_state_id=…` on any signed-in route
    Then Plaid Link re-opens with the same link token and the full return URL
    When the user finishes Plaid Link with a public_token
    Then `POST /api/plaid/exchange` runs and the toast says "Bank connected"
    And the user lands on /finance with the OAuth params stripped

  Scenario: OAuth bank redirect returns after the link token expired
    Given no unexpired link token is stored in the browser
    When the browser lands on a signed-in route with `?oauth_state_id=…`
    Then the toast says "Bank link expired" and asks the user to connect again
    And the user lands on /finance with the OAuth params stripped

  Scenario: Plaid's window takes clicks, for a first and a second bank
    Given the Manage Accounts dialog is open
    When the user clicks any of the connect buttons
    Then the dialog closes so Plaid's window is the only thing on screen that takes clicks
    When the user finishes or closes Plaid
    Then the dialog comes back, listing what is connected
    And connecting a second bank straight away works the same way

  Scenario: Connecting the same bank login twice adds nothing
    Given a bank is already connected
    When the user connects the same login at that bank again
    Then no accounts are added, and the extra connection is removed at Plaid
    And a notice says the bank is already linked
    And a second login at that bank adds only the accounts not already connected

  Scenario: Connect an investment or retirement account
    When the user clicks "Investments or retirement" in the Manage Accounts dialog
    Then `POST /api/plaid/link-token` is called with kind "investments"
    And Plaid Link opens asking for investment data, so a 401(k)-only login can connect
    And the account's balance appears in the brokerage or retirement group on the money dashboard

  Scenario: Connect a mortgage or loan
    When the user clicks "Mortgage or loan" in the Manage Accounts dialog
    Then `POST /api/plaid/link-token` is called with kind "loans"
    And Plaid Link opens asking for loan details, so a mortgage-only login can connect

  Scenario: Button labels stay inside their buttons
    Given the Manage Accounts dialog is open
    Then every button label sits inside its button at desktop and phone widths
    And "Investments or retirement" and "Mortgage or loan" share a row only when both fit
    And a label twice as long wraps onto more lines and its button grows taller

  Scenario: A login with no bank or card accounts skips the transaction pull
    Given a linked login that holds only investment or loan accounts
    When sync runs
    Then balances are refreshed and no transactions are requested

  Scenario: Interest rates and payments come from the lender
    Given a linked login with a credit card, mortgage or student loan
    When sync runs
    Then the account's interest rate and monthly payment are saved where the lender reports them
    And a lender that reports neither does not fail the sync

  Scenario: Transactions sync incrementally via /transactions/sync
    When the user clicks the refresh icon on a linked Plaid item
    Then `POST /api/plaid/sync` runs
    And only added/modified/removed transactions since the last cursor are processed
    And the cursor on `plaid_items` is advanced
    And the result toast reports "+X / ~Y / −Z transactions"

  Scenario: Plaid sync with a stored cursor (no full re-pull)
    Given a Plaid item with `transactions_cursor` set from a prior sync
    When sync runs again
    Then the call uses the existing cursor (not a full pull)
    And only deltas are applied

  Scenario: Plaid auth revoked / item login required
    When Plaid returns an `ITEM_LOGIN_REQUIRED` error
    Then the toast surfaces a clear message asking the user to reconnect
    And the connection is flagged in the UI

  Scenario: Unlink a Plaid item
    When the user clicks "Unlink" on a connected bank
    Then `POST /api/plaid/items/:id/remove` is called
    And the `plaid_items` row + associated `bank_accounts` are removed

  # ---- Transactions ------------------------------------------------------

  Scenario: Transactions list filtered by category
    When the user clicks a category in the breakdown
    Then only transactions with that category are listed below

  Scenario: Update a transaction's category
    When the user changes a transaction's category
    Then `finance.updateTransaction` persists the change
    And the breakdown re-aggregates immediately

  # ---- Insights / charts -------------------------------------------------

  Scenario: Spend-by-category pie chart
    Then categories sum to 100% of spend in the displayed period
    And empty categories don't render

  Scenario: Account balance trend
    Then each account's monthly_balances renders as a line chart
    And the most-recent month's value matches the current `balance`
