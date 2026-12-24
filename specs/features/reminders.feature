Feature: Reminders for the planning rhythm
  Each adult can be reminded of the weekly sync, the money date and the
  quarterly review. Reminders go by email to the address that adult signs
  in with. Everything is off until that adult turns it on, and nobody can
  turn one on for someone else. A reminder goes out once, and not at all
  when the thing is already done. The email carries no family details.

  Background:
    Given I am signed in as an adult in a family

  Scenario: Reminders are off until I turn them on
    When I open Settings
    Then the "Reminders" card says they go by email to my sign-in address
    And "Weekly sync", "Money date" and "Quarterly review" are all "Off"
    And it says "Nothing is sent until you turn one on."

  Scenario: I choose when, and it is kept
    When I turn on "Weekly sync"
    Then it says "Sundays at 6 pm"
    When I change the day to Wednesday and the time to 7 am
    Then it says "Wednesdays at 7 am"
    And it is still so after a reload
    When I turn on "Money date" and "Quarterly review"
    Then they say "First Saturday of the month at 10 am"
      and "First Saturday of March, June, September and December at 10 am"
    And the card names the time zone the times are in
    When I turn "Weekly sync" off again
    Then it says "Off" and its day and time are kept for next time

  Scenario: A test email goes to me, at most once a minute
    When I press "Send me a test email"
    Then I am told whether it was sent to my address
    When I press it again straight away
    Then I am told "A test was just sent. Try again in a minute."

  Scenario: A due reminder is sent once, and not when the thing is done
    Given my weekly sync reminder is on for today, from midnight
    And another family has done this week's sync, with the same reminder on
    When the server next checks
    Then my reminder is sent, and the card says "Last sent" today
    And the other family gets none
    When the server checks again
    Then mine is not sent a second time

  Scenario: Each adult's reminders are their own
    Given a second adult has joined my family
    When I turn on my weekly sync reminder
    Then the second adult's reminders are still all off
    And their card names their own address, not mine

  Scenario: The server keeps the same rules, and keeps other families out
    Then a reminder needs on or off, a day of the week and an hour
    And the time zone must be one that exists
    And reading, changing and testing reminders all need a sign-in
    And someone from another family can do none of them in mine

  Scenario: The reminders card fits a phone
    Given all three reminders are on
    When I open Settings at 390 and at 320 pixels wide
    Then nothing in the card sticks out sideways
    And each switch row, picker and button is at least 44 pixels tall

  # Not covered by a browser test: the email itself arriving in an inbox.
  # That needs a real email provider and an inbox to read; the tests run
  # with the provider off and check what the server records instead.
