Feature: Home — today and the week ahead
  The first screen. It shows what the family has on today and over the next
  six days, and who has each thing. Everything is on the page when it opens:
  nothing has to be tapped to read it.

  Background:
    Given the user is signed in and has set up their family

  Scenario: Home is the first screen
    When the user finishes setup, signs in, or opens Homebase
    Then Home opens
    And Home is the first entry in the menu

  Scenario: Today shows events, meals and tasks with who has each one
    Given an event today, a meal planned for today and a task due today
    When the user opens Home
    Then "Today" lists the event with its time and who has it
    And it lists the meal by name beside "Dinner"
    And it lists the task with who it is assigned to
    And the reader's own things say "You"

  Scenario: A task nobody has says so
    Given a task due today that is assigned to no one
    When the user opens Home
    Then the task shows "No one yet"

  Scenario: An overdue task stays under Today until it is finished
    Given a task whose day has passed and is not finished
    When the user opens Home
    Then "Today" lists it, marked "Overdue" with the day it was due

  Scenario: Finishing a task from Home
    When the user ticks a task on Home
    Then the task is crossed out
    And it is finished on the Tasks page too
    And it stays in view until the user leaves Home, so a tick made by mistake can be undone

  Scenario: The week ahead shows each of the next six days
    Given an event that repeats every day
    When the user opens Home
    Then each of the next six days lists it
    And a day with nothing on it says "Nothing planned"

  Scenario: Home fits a phone
    Given a phone-sized screen
    When the user opens Home
    Then nothing runs off the side of the screen, however long a title is
    And the menu bar shows Home, Calendar, Tasks, Meals and Finance
    And each entry is at least 44 points tall

  Scenario: Events from a synced calendar show on Home
    Given a calendar is connected
    When the user opens Home
    Then its events are listed alongside events made in Homebase
    And if they cannot be loaded, Home says so and shows the events saved in Homebase
    # No Playwright test: it needs a real Google, Outlook or iCloud account.
