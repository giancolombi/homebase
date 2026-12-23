Feature: Monthly money date
  Once a month the two adults sit down for about 45 minutes and look at the
  family's money. The page has a fixed agenda, in the same order every
  month, filled in from what the family already keeps in Finance: last
  month, where things stand, big costs coming up, savings goals, lines
  worth a talk, the family business kept apart, and a wrap-up note. It is
  about money only: no tasks, chores or who did what.

  Background:
    Given I am signed in as an adult in a family

  Scenario: The money date is offered on Home and has a fixed agenda
    When I open Home
    Then the "Money date" row names last month and says "Not done yet"
    When I open it
    Then I see "Money date", "About 45 minutes"
    And seven numbered steps: last month, where things stand, coming up,
      savings goals, worth a talk, family business kept separate, wrap up
    And it says it is looking at last month and is not done yet

  Scenario: Last month and where things stand are filled in from Finance
    Given accounts with take-home pay of $8,000 and spending of $3,700 last month
    When I open the money date
    Then "Last month" shows take-home pay $8,000, spending $3,700 and saved $4,300
    And says "54% of take-home pay"
    And "Where things stand" shows net worth $30,500 and debt $1,500

  Scenario: With nothing in Finance yet it says so plainly
    Given no accounts are connected
    When I open the money date
    Then "Last month" says there are no transactions for last month
    And "Coming up" says "No big costs planned or expected."
    And "Savings goals" says "No savings goals yet. Add one in Finance."
    And all seven steps are still shown

  Scenario: Overspending against the budget is named
    Given a budget of $500 for groceries and $1,000 for entertainment
    And $900 of groceries and $800 of entertainment last month
    When I open the money date
    Then "Last month" says "Over budget: Groceries by $400."

  Scenario: Coming up and savings goals come from the saved plan
    Given a planned cost "Car insurance" of $1,200 next month
    And a savings goal "House deposit" of $40,000 linked to savings holding $20,000
    When I open the money date
    Then "Coming up" lists "Car insurance" with $1,200
    And "Savings goals" shows "House deposit" with "$20,000 of $40,000"
    And says the monthly leftover covers what the goals need

  Scenario: Family business money is kept separate
    Given a household account and an account marked as family business
    When I open the money date
    Then "Family business, kept separate" shows profit $6,000,
      $3,000 paid to the household and $9,000 business cash on hand
    And "Where things stand" counts the household account only
    Given no account is marked as family business
    Then that step says so and points to Finance

  Scenario: Marking the money date done keeps the note
    When I write "Move 500 a month to the house fund" in the wrap up
    And press "Mark this money date done"
    Then I see "Money date marked done"
    And the page says "Done on" today "by you"
    And the button now says "Save notes"
    And the note is still there after a reload
    And the "Money date" row on Home says "Done"
    And the headline numbers as they stood are kept with it

  Scenario: Next time shows last time's note and what changed
    Given a money date was done two months ago with a note and a net worth of $29,000
    When I open the money date
    Then "From last time" shows that month and its note
    And net worth says "+$1,500 since the money date for" that month

  Scenario: The server keeps the same rules, and keeps other families out
    Then a money date is named by the first day of its month
    And its numbers must be amounts, and its note at most 1,000 characters
    And marking it done twice changes the note only
    And another family can neither read nor mark my money dates

  Scenario: The money date fits a phone
    Given accounts, a budget, planned costs, goals and a family business
    When I open the money date at 390 and at 320 pixels wide
    Then nothing sticks out sideways
    And every button is at least 44 pixels tall and fully on screen
