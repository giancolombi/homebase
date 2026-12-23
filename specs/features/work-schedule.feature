Feature: Work schedule entered by hand
  A work calendar that cannot be synced is kept in Homebase as a usual week
  plus one-off changes. A change has only a type, a start and an end: no
  meeting titles, no attendees. Either adult can enter it for either adult.

  Background:
    Given I am signed in as an adult in a family

  Scenario: Set a usual week
    When I open "Edit work hours" from Home
    And I tick a weekday under "Your usual week" and set it from 08:30 to 16:30
    And I press "Save hours"
    Then I see "Work hours saved"
    And the hours are still there after I reload the page
    And on that weekday Home shows "08:30–16:30" and "Usual hours" under "Work" beside "You"

  Scenario: A day cannot end before it starts
    When I set a ticked day to end before it starts
    Then I see which day is wrong
    And "Save hours" cannot be pressed

  Scenario: Add a one-off change from Home in one step
    When I press "Work change" on Home
    And I choose the type "Late", from 17:00 to 20:00 today
    And I press "Add change"
    Then Home shows "Late 17:00–20:00" under "Work" beside "You"
    And nothing but the person, the type and the times was asked for

  Scenario: Remove a one-off change
    Given I have added a one-off change
    When I press its remove button on "Work hours" and confirm
    Then the change is gone from "Work hours" and from Home

  Scenario: A change over several days shows on each day
    When I add "Travel" from tomorrow 06:00 until 19:00 two days later
    Then tomorrow shows "Travel from 06:00"
    And the day after shows "Travel all day"
    And the last day shows "Travel until 19:00"

  Scenario: A family event that clashes with a work change is flagged
    Given I have an event today from 17:30 to 18:00
    And I have another event today from 07:00 to 07:30
    When I add the change "Late" from 17:00 to 20:00 today
    Then Home shows "Clashes with work: Late 17:00–20:00" on the first event
    And the second event has no warning

  Scenario: Confirm the next two weeks
    Given "The next two weeks" says "Not confirmed yet."
    When I press "Confirm the next two weeks"
    Then it says "Confirmed through" the day 13 days from today
    And it still says so after I reload the page

  Scenario: One adult enters the other adult's work
    Given my family has a second adult called Alex
    When I save a usual week under "Alex's usual week"
    And I add a one-off change with "Who" set to Alex
    Then Home shows both beside "Alex"

  Scenario: The server keeps the same rules
    Then a change that ends before it starts is refused
    And a change with a type other than busy, late, travel or on-call is refused
    And a change for someone outside my family is refused
    And someone from another family cannot read my family's work schedule
    And someone who is not signed in cannot read it

  Scenario: Work hours fit a phone
    Given a phone screen 390 or 320 points wide
    Then "Work hours" and the "Add a work change" dialog fit without sideways scrolling
