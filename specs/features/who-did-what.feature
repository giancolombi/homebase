Feature: Who did what
  The split of household work is made visible instead of felt. Each adult
  says what they did today with one tap, for themselves only. Once a week,
  in the weekly sync, the two look back at the last seven days: the other
  adult's work first, in words and weekdays. There are no points, totals,
  streaks or rankings. The family tries it for four weeks, then decides.

  Background:
    Given I am signed in as an adult in a family

  Scenario: Nothing is logged until the family starts a trial
    When I open Home
    Then there is no "What did you do today?" box
    When I open the weekly sync
    Then step 1, "Looking back: who did what", explains the idea in a sentence
    And offers "Start a 4-week trial"

  Scenario: Start a 4-week trial
    Given the family has the areas "Laundry" and "Meals"
    When I press "Start a 4-week trial" in the weekly sync
    Then I see "Trial started"
    And step 1 says "Week 1 of 4 of your trial"
    And Home shows "What did you do today?" with "Laundry", "Meals" and "Planning"

  Scenario: One tap logs it, a second tap takes it back
    Given the family is logging
    When I tap "Meals" on Home
    Then "Meals" is marked as done today, and still is after a reload
    When I tap "Meals" again
    Then it is no longer marked, and still is not after a reload

  Scenario: Planning counts as work
    Given the family is logging and has no areas yet
    Then "Planning" is still offered on Home
    When I tap "Planning"
    Then the weekly sync lists "Planning" under "You" with today's weekday

  Scenario: The look back shows the other adult first
    Given a second adult has joined the family
    And they have logged "Meals" and "Planning" today
    And I have logged "Laundry" today
    When I open the weekly sync
    Then step 1 shows what they did above what I did
    And each line is a name and the weekdays, with no totals
    And when they open the weekly sync, my work is shown above theirs

  Scenario: After four weeks the family decides
    Given the trial started four weeks ago
    When I open the weekly sync
    Then I am asked "The 4 weeks are up. Keep it, or stop?"
    And logging still works on Home until we decide
    When I press "Keep it"
    Then the question is gone and the box stays on Home

  Scenario: Stopping deletes nothing
    Given the family is logging and I have logged "Meals" today
    When I press "Stop logging" in the weekly sync
    Then I see "Logging stopped" and "Nothing was deleted."
    And the box is gone from Home
    When I press "Start a new 4-week trial"
    Then the box is back on Home with "Meals" still marked for today

  Scenario: The server keeps the same rules
    When a log is sent while logging is off
    Then it is refused
    And a blank label, a day more than a week back, and another family's area are refused
    And a second tap on the same day adds nothing
    And someone who is not signed in is refused
    And someone from another family cannot read, log, take back or change the trial

  Scenario: Who did what fits a phone
    Given areas with long names, and several logged
    When I open Home and the weekly sync on a screen 390 or 320 points wide
    Then nothing runs off the side of the page
    And every button is at least 44 points tall
