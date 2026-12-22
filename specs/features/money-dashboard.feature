Feature: Family money dashboard
  As a couple planning our family's money
  We want one dashboard we can use all year, every year
  So that we always know where we stand, what is left over, and whether our goals fit

  # Playwright: e2e/money-dashboard.spec.ts
  #
  # Nothing in the dashboard is tied to a fixed date. Every period is worked
  # out from today's date, the current calendar year and the previous one.
  # Household money and family-business money are never mixed.

  Background:
    Given the user is signed in and has completed onboarding
    And the user is on "/finance"

  # ---- View selector ------------------------------------------------------

  Scenario: The short version fits on one screen
    Then net worth, the monthly leftover and the savings rate are shown at the top
    And one chart shows what comes in, what goes out and what is left over, on one scale
    And the chart's title says the takeaway in plain words, such as "$4,300 is left over each month"
    And each of the eight sections is closed, showing only its title and one line
    When the user opens "1. Where we stand today"
    Then that section's detail is shown
    And the other sections stay closed

  Scenario: The chart shows when goals cost more than the leftover
    Given goals that need $10,500 a month and a monthly leftover of $4,300
    Then the chart's title reads "Goals need $6,200 a month more than is left over"
    And the shortfall is drawn in a different colour next to the left-over amount

  Scenario: The money dashboard is the first thing on the Finance page
    Then the "Money dashboard" tab is selected
    And the view selector offers "Annual planning", "Quarterly review" and "Monthly money date"
    And the eight sections appear in this order:
      | 1. Where we stand today              |
      | 2. How the period went               |
      | 3. Monthly cash flow                 |
      | 4. Big costs coming up               |
      | 5. Goals tracker                     |
      | 6. Protection checklist              |
      | 7. Family business, kept separate    |
      | 8. Year-end snapshot                 |

  Scenario: Each view sets its own period from today's date
    When the user chooses "Monthly money date"
    Then the period shown is last calendar month, compared with the same month a year earlier
    When the user chooses "Quarterly review"
    Then the period shown is the latest finished quarter, compared with the same quarter a year earlier
    When the user chooses "Annual planning"
    Then the period shown is the current calendar year, compared with the previous calendar year

  Scenario: Annual planning opens by default at year end
    Given today is in December
    Then "Annual planning" is the selected view
    But in any other month "Monthly money date" is the selected view

  # ---- 1. Where we stand today -------------------------------------------

  Scenario: Net worth, accounts by type and emergency fund
    Given the family has a checking account, a high-yield savings account and a credit card
    Then net worth is what is saved and invested minus what is owed
    And accounts are grouped under "Cash", "High-yield savings" and the other types, with balances
    And the emergency fund shows cash we can reach quickly and the months of essential costs it covers

  Scenario: Debts are listed with the highest interest rate first
    When the user opens the settings for a debt and saves its interest rate and minimum payment
    Then the debt shows that interest rate and minimum payment
    And debts are ordered from the highest interest rate to the lowest

  Scenario: The debts table fits a phone screen
    Given a debt with a saved interest rate and minimum payment
    When the user opens "Where we stand today" on a phone
    Then the table shows each debt and its balance
    And the interest rate and minimum payment sit under the debt's name
    And the table does not scroll sideways
    And on a wider screen the interest rate and minimum payment keep their own columns

  Scenario: A debt's rate and payment are filled in when the lender reports them
    Given a linked debt whose lender reports an interest rate and a monthly payment
    Then the debt shows those without the user typing them
    And values the user saves in the debt's settings take their place
    And a debt at 8% interest or more is flagged under "Worth a talk"

  # ---- 2. How the period went --------------------------------------------

  Scenario: Spending is compared with the budget and with last year
    Given the family spent $900 on groceries and $800 on entertainment last month
    When the user sets a monthly budget of $700 for groceries and $1,000 for entertainment
    Then groceries is flagged "$200 over"
    And entertainment is flagged "$200 under"
    And each category also shows the same period last year
    And the budget is still there after the page is reloaded

  Scenario: Savings rate and net worth change
    Then the savings rate is what was saved divided by take-home pay, for the period and for the year to date
    And the net worth change over the period is shown

  Scenario: The spending table fits a phone screen
    Given a budget is saved for a category
    When the user opens "How the period went" on a phone
    Then the table shows each category and what was spent
    And the budget and last year's figure sit under the category name
    And the table does not scroll sideways
    And on a wider screen the budget and last year keep their own columns

  Scenario: A category shows who the money went to
    When the user opens a category under "Spending by category"
    Then the payees in that category for the period are listed with what each was paid, biggest first

  Scenario: A payee can be moved to the right category
    Given "Concert tickets" is counted under "Entertainment"
    When the user opens "Entertainment" and changes the category for "Concert tickets" to "Travel"
    Then every payment to "Concert tickets" is counted under "Travel" instead
    And the choice is still there after the page is reloaded

  # ---- 3. Monthly cash flow ----------------------------------------------

  Scenario: The monthly leftover stands out
    Given take-home pay of $8,000, fixed bills of $2,000 and flexible spending of $1,700 in each of the last 3 months
    Then the monthly leftover reads "$4,300"
    And averages are shown for the last 3 and the last 12 months
    And fixed bills are broken down into housing, utilities, insurance, debt payments, subscriptions and childcare

  Scenario: Card payments and moves between our own accounts are not spending
    Given a credit card payment leaves checking and arrives on the card
    Then it is counted neither as spending nor as income

  # ---- 4. Big costs coming up --------------------------------------------

  Scenario: Add a cost of our own and it stays saved
    When the user adds a cost "Summer trip" of $3,000 two months from now
    Then "Summer trip" is listed under that month with its amount
    And it is still listed after the page is reloaded

  Scenario: Last year's bills are suggestions, not part of our list
    Given a large bill was paid once in the last 12 months in a category that recurs
    Then it is not in our list of costs and not in the 12-month total
    And "1 bill from last year may come round again" is shown under the list

  Scenario: Add a suggested bill to our costs
    When the user opens the suggestions and clicks "Add" on a bill
    Then the cost form opens filled in with its name, amount and month
    And after saving it is listed as ours, counted in the total, and no longer suggested

  Scenario: Dismiss a suggested bill
    When the user clicks "Dismiss" on a suggested bill
    Then it is no longer suggested
    And it stays dismissed after the page is reloaded

  # ---- 5. Goals tracker --------------------------------------------------

  Scenario: The monthly amount is worked out for each goal
    When the user adds a goal "House deposit" of $120,000 due 12 months from today with nothing saved
    Then the goal needs "$10,000" a month
    And its horizon, target date, linked account, amount now, owner and status are shown

  Scenario: A goal linked to an account follows that account's balance
    Given a high-yield savings account holding $20,000
    When the user adds an emergency fund goal of $26,000 due in 12 months linked to that account
    Then the amount now is "$20,000"
    And the goal needs "$500" a month

  Scenario: Warn when goals cost more than the monthly leftover
    Given the monthly leftover is $4,300
    And the active goals need $10,500 a month
    Then a warning says goals cost $6,200 a month more than the leftover
    And a funding order is suggested: emergency fund, then employer retirement match, then high-interest debt, then short, medium and long-term goals

  Scenario: Finished goals move to a history view
    When the user marks "House deposit" as done
    Then it leaves the active goals
    And it appears under goal history with the date it was finished
    And it can be reopened

  # ---- 6. Protection checklist -------------------------------------------

  Scenario: Protection items start as missing
    Then life insurance, disability insurance and a will are listed for each adult
    And guardianship is listed for each child
    And a beneficiary check is listed for each account
    And each item is marked "Missing" and "Never reviewed"

  Scenario: Record what is in place
    When the user updates life insurance to "Done" with $500,000 of cover
    Then the item shows "Done", the coverage amount and today's review date

  Scenario: Flag items not reviewed in the last 12 months
    Given an item was last reviewed more than 12 months ago
    Then it is flagged "Review due"

  # ---- 7. Family business, kept separate ---------------------------------

  Scenario: Business money is kept out of the household numbers
    Given a business checking account with revenue, costs and a transfer to the household
    When the user marks that account as "Family business"
    Then household net worth no longer includes the business cash
    And the business section shows revenue, costs and profit for the period and the same period last year
    And the transfer is shown as what the business paid the household
    And business cash on hand is shown

  Scenario: Track what the business pays the household this year
    When the user saves a target of $60,000 for the year
    Then progress shows what has been paid so far against $60,000

  # ---- 8. Year-end snapshot ----------------------------------------------

  Scenario: Save a snapshot of every number
    When the user saves this year's snapshot
    Then the snapshot is listed with the year, the date and the headline numbers
    And its full numbers can be opened
    And it is still listed after the page is reloaded

  # ---- Plain language ----------------------------------------------------

  Scenario: Labels are written for people
    Given the bank sent a transaction categorised "FOOD_AND_DRINK"
    Then no bank code such as "FOOD_AND_DRINK" appears anywhere on the Finance page
    And the "Accounts and spending" tab shows it as "Food and drink"

  Scenario: Things worth a talk are flagged
    Then idle cash, bank fees, unused accounts and high-interest debt are listed under "Worth a talk" when they apply

  Scenario: Repeated lines under "Worth a talk" are grouped
    Given two debts have no interest rate saved
    Then "Worth a talk" shows one line, "Add the interest rate for 2 debts", not one line for each debt
    And accounts that have gone quiet share one line in the same way

  Scenario: A line under "Worth a talk" can be dismissed
    When the user dismisses a line under "Worth a talk"
    Then the line is gone and stays gone after the page is reloaded
    And it comes back at the start of the next calendar year if it still applies
    When the user chooses to show the dismissed lines again
    Then the line is back

  Scenario: Money moved between our own accounts is not an expense
    Given a transfer from checking to savings and a payment from checking to a credit card
    Then neither is listed under "Expenses by Category" on the "Accounts and spending" tab
    And the card payment is not counted as a bill on the dashboard, including for a card added by hand
