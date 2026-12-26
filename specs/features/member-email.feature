Feature: An adult's email can be added or changed until they join
  An adult can be added to the family without an email, or with the wrong
  one. Until they join, anyone in the family can add or correct it, so an
  invite can always be sent. After they join it is the address they sign in
  with, and it is not changed here.

  Background:
    Given I am signed in as an adult in a family

  Scenario: An adult added without an email is given one, invited, and joins
    Given I added Alex as an adult without an email
    Then Settings offers "Add email" for Alex and no "Send Invite"
    When I add an email for Alex
    Then Alex's row shows the email and offers "Send Invite"
    When I send the invite and Alex opens the link
    Then Alex can set a password and join the family

  Scenario: Correcting the email stops the old invite link
    Given I added Alex with a mistyped email and sent the invite
    When I change Alex's email to the right one
    Then the old invite link says it is no longer valid
    When I send the invite again
    Then the new link works for the right email

  Scenario: The email of someone who has joined is not changed here
    Given Alex has joined
    Then Settings offers no "Change email" for Alex
    And the server refuses to change it

  Scenario: The server's rules
    Then an address that is not an email is refused
    And an email someone else in the family already has is refused
    And a child cannot be given an invite email
    And a request without a sign-in is refused
    And someone from another family cannot set it

  Scenario: The row fits a phone
    Given an adult with a long name and a long email who has not joined
    When I open Settings on a phone 390 or 320 wide
    Then nothing in their row runs off the side
    And "Change email" is at least 44 high
