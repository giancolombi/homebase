Feature: App shell — the frame around every page
  The menu, each page's header and the way to Settings look and behave
  the same on Home, Calendar, Tasks, Meals, Finance and Settings.

  Background:
    Given the user is signed in

  Scenario: Header lines meet on a wide screen
    Given a wide screen that shows the side menu
    When the user opens Home, Calendar, Tasks, Meals, Finance or Settings
    Then the line under the menu's header meets the line under the page's header

  Scenario: Every page has one title, named as in the menu
    When the user opens Home, Tasks, Meals, Finance or Settings
    Then the page shows one title
    And the title is the same word as the menu entry
    And on Calendar the one title is the date shown

  Scenario: The family's avatars open Settings
    Given a wide screen that shows the side menu
    When the user presses the family's avatars at the bottom of the menu
    Then Settings opens, where the family is managed
    And the Settings entry in the menu is marked as the current page

  Scenario: The family's avatars open Settings on a phone
    Given a phone-sized screen
    When the user presses the family's avatars in the top bar
    Then Settings opens
    And the avatars and the gear are one target at least 44 points tall
