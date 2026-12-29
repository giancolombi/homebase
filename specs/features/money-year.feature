Feature: Yearly money session
  Once a year the adults look back at the whole year's money. One page has
  the same five steps every year. Its numbers and notes are the ones kept at
  each monthly money date, so nothing is entered twice. Nothing is scored,
  and nothing is changed without one of the adults pressing a button.

  Background:
    Given I am signed in as an adult in a family

  Scenario: The page has five steps for the year looked back on
    When I open the yearly money session
    Then it says which year it looks back on: this year in November and
      December, last year the rest of the time
    And it lists five steps: the year in numbers, what you decided along
      the way, the full picture, money goals for the year ahead, and wrap up
    And it says it is not done yet for that year
    And with no money dates it says "No money dates were done" and shows
      no chart and no made-up numbers

  Scenario: The year in numbers comes from the monthly money dates
    Given money dates for January, February and June, and one for the
      December before
    When I open the yearly money session
    Then the picture's title says what was saved over those three months
    And a month that spent more than came in counts against the total
    And a month with no money date is a gap, not a zero
    And net worth shows the latest figure and the change since the
      December money date
    And the emergency fund and business cash are the latest ones kept
    And the months with no money date are named
    And the same numbers are there as a table for a screen reader

  Scenario: What we decided along the way
    Given notes were written at two of the year's money dates
    When I open the yearly money session
    Then step 2 lists each note under its month, oldest first

  Scenario: Money goals for the year ahead
    Given next year has a Money goal, a Family business goal and a Health
      goal
    When I open the yearly money session
    Then step 4 lists the Money and Family business goals and not the
      Health one
    And a link opens Goals for next year

  Scenario: I mark the session done, and the notes are kept
    When I write what we decided and press "Mark the money session done"
    Then the page says it was done today, by me
    And the notes are still there after a reload
    When I change the notes and press "Save notes"
    Then the notes change and the day it was first done is kept
    And the next year has its own empty notes and shows this year's as
      "From last time"

  Scenario: It is reached from yearly planning and the money date
    When I open yearly planning
    Then its money step links to the yearly money session for the year
      just ending
    When I open the money date
    Then a row at the bottom opens the yearly money session

  Scenario: Other families are kept out
    Given another family
    Then they cannot read or change our yearly money sessions
    And a year that is not a year is turned away
    And asking for one year's money dates returns that year's and the
      December before, and nothing else

  Scenario: The page fits a phone
    Given long notes and a long goal title
    When I open the yearly money session on a narrow phone
    Then nothing sticks out sideways
    And every button is at least 44 pixels tall
