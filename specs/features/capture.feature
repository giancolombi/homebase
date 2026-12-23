Feature: One-step capture
  Either adult types one line into the box on Home. Homebase proposes what it
  is: a line with a time is an event, anything else is a task. Nothing is
  written to the calendar or the task list until one adult says yes, and
  either adult can.

  Background:
    Given I am signed in as an adult in a family

  Scenario: Capture a line in one step
    When I type "Dentist tomorrow 3pm" into the box on Home
    Then I see "Looks like an event: Tomorrow · 15:00–16:00" before I save it
    When I press "Capture"
    Then the line is listed under "Waiting for a yes" as "Dentist", an event tomorrow from 15:00 to 16:00
    And it says who wrote it and shows the words as typed
    And the box is empty again
    And nothing has been added to the calendar

  Scenario: Approve an event
    Given "Dentist tomorrow 3pm" is waiting for a yes
    When I press "Add to calendar"
    Then I see "Added to the calendar"
    And "Dentist" shows on tomorrow in the week ahead at 15:00
    And the line has left "Waiting for a yes"
    And after a reload the event is still there and the line has not come back

  Scenario: A line with no time is a task
    When I capture "Call the plumber tomorrow"
    Then it is proposed as a task due tomorrow
    And "Event" cannot be chosen, and I am told why
    When I press "Add to tasks"
    Then I see "Added to tasks"
    And "Call the plumber" shows on tomorrow in the week ahead with "No one yet"

  Scenario: Change what a line is before approving it
    When I capture "Submit the form by tomorrow 5pm"
    Then it is proposed as a task, because "by" means a deadline
    When I choose "Event"
    And I press "Add to calendar"
    Then "Submit the form" shows on tomorrow in the week ahead at 17:00

  Scenario: Dismissing a line asks first
    Given a line is waiting for a yes
    When I press "Dismiss"
    Then I am asked "Dismiss this line?"
    And "Keep it" keeps it
    And "Dismiss" takes it off the list, and nothing is added

  Scenario: The other adult approves what I captured
    Given a second adult has joined the family
    And I have captured "Nursery visit tomorrow 10am"
    When the other adult opens Home
    Then they see my line, with my name as the one who wrote it
    When they press "Add to calendar"
    Then the event is on the calendar for both of us
    And the line is gone from my list too

  Scenario: A line is approved once only
    Given a line is waiting for a yes on my screen
    And the other adult has already dealt with it
    When I press "Add to calendar"
    Then I see "Not added" and that someone has already dealt with it
    And nothing is added a second time

  Scenario: The server keeps the same rules
    When a line is sent empty or longer than 200 characters
    Then it is refused
    And closing a line without saying approved or dismissed is refused
    And a second close of the same line is refused
    And someone who is not signed in is refused
    And someone from another family cannot read or close my lines

  Scenario: Capture fits a phone
    Given a long line is waiting for a yes
    When I open Home on a screen 390 or 320 points wide
    Then nothing runs off the side of the page
    And every button in the capture box is at least 44 points tall
