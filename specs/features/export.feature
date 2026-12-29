Feature: Our data stays ours
  Any adult can download a copy of everything the family keeps in Homebase,
  as one file, whenever they like. The copy leaves out passwords and the keys
  that link banks and calendars. Taking a copy changes nothing.

  Background:
    Given I am signed in as an adult in a family

  Scenario: I download a copy of everything
    Given the family has a goal "Save for the roof"
    When I open Settings and press "Download a copy" on the "Your data" card
    Then a file named "homebase-" followed by today's date is saved
    And it holds the family, its members, my account and the goal
    And it has a section for every kind of record Homebase keeps
    And the card says the file was saved and how many records it holds

  Scenario: The copy holds no passwords or keys
    When I download a copy
    Then no part of it is a password, a key, a token or an invite link
    And my password is nowhere in the file
    And the file says what was left out

  Scenario: What only this browser holds is in the copy
    Given this browser holds a food restriction and a recipe rating
    When I download a copy
    Then the file holds them under "thisDevice"
    And it says they were kept only in this browser

  Scenario: Food settings the family shares are not repeated
    Given the family's records already hold a food restriction and a rating
    When I download a copy from a browser that holds the same ones
    Then they are in the family's records
    And they are not repeated under "thisDevice"

  Scenario: Each adult takes their own copy
    Given Sam has turned on a reminder and added a goal
    And Alex has joined the family
    When Alex downloads a copy
    Then it holds the family's goal
    And it holds Alex's account and not Sam's
    And it holds none of Sam's reminders
    And Sam's own copy holds Sam's reminder

  Scenario: Other families are kept out
    Then a request without a sign-in is refused
    And a request without a family is refused
    And someone from another family cannot take a copy of ours
    And their own copy holds nothing of ours

  Scenario: The card fits a phone
    When I download a copy on a phone 390 or 320 wide
    Then nothing on the "Your data" card runs off the side
    And the button is at least 44 high

  # Not covered by a browser test: saving the file inside the phone app.
  # The tests run in a desktop browser.
