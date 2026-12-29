Feature: Who owns what
  The work of running the home is split into areas. Each area has one owner,
  a written "good enough" standard, who else helps, and who covers when the
  owner is away. Either adult can add or change any area. Nothing is scored.

  Background:
    Given I am signed in as an adult in a family

  Scenario: Add an area from an idea
    When I open "Set up areas" from Home
    And I tap the idea "Laundry"
    And I choose the owner "You"
    And I write what good enough looks like
    And I press "Add area"
    Then "Laundry" is listed under "You" with its standard and "1 area"
    And "Laundry" is no longer offered as an idea
    And it is still there after I reload the page
    And Home shows "Laundry" beside "You" under "Who owns what"

  Scenario: An area nobody owns yet
    When I add an area of my own with no owner
    Then it is listed under "No one yet" with "No standard written yet"
    And my own list says "Nothing yet"

  Scenario: Give an area an owner and some help
    Given an area nobody owns
    When I press "Change" on it
    And I choose the owner "You" and write who else helps
    And I press "Save area"
    Then it moves under "You" and shows the help
    And "No one yet" is gone

  Scenario: The other adult owns an area and I cover
    Given the family has a second adult, Alex
    When I add "Meals" with the owner "Alex", cover "You" and a cover plan
    Then "Meals" is listed under "Alex" with "Cover: You" and the plan
    And Home shows "Meals" beside "Alex" and "Nothing yet" beside "You"

  Scenario: Nobody covers for themselves
    Given the family has a second adult, Alex
    When I choose the owner "Alex" for an area
    Then "Alex" cannot be chosen as the cover

  Scenario: Deleting an area asks first
    Given an area "Garden"
    When I press "Change" on it and then "Delete"
    Then I am asked "Delete this area?"
    And "Keep it" keeps it
    And "Delete" removes it for good

  Scenario: Two areas cannot share a name
    Given an area "Bills"
    When I add another area called "bills"
    Then I see "Not saved" and that there is already an area with that name
    And what I typed is still in front of me

  Scenario: Cover shows on Home while the owner travels for work
    Given the family has a second adult, Alex
    And I own "Meals" with Alex as cover, and "Bills" with no cover
    When I add a work change of type "Travel" for tomorrow and the day after
    Then each of those days on Home shows "Alex covers Meals" and "You are away"
    And each shows "Bills" with the warning "No one covers this"
    And today shows no cover line

  Scenario: The server keeps the same rules
    When an area is sent with no name, with the owner as their own cover, or with someone outside the family
    Then it is refused
    And a second area of the same name is refused
    And someone who is not signed in is refused
    And someone from another family cannot read, add, change or delete my areas

  Scenario: Who owns what fits a phone
    Given areas with long names and long notes
    When I open "Who owns what" on a screen 390 or 320 points wide
    Then nothing runs off the side of the page
    And the form fits the screen with no picker or button cut off
    And every button is at least 44 points tall

  # Time away for the usual help: a cleaner, a grandparent. Only a first and
  # a last day are kept, so cover can be planned ahead.

  Scenario: I add when the help is away
    Given an area "Childcare" with help "Grandma, most Mondays"
    And an area "Bills" with no help
    When I press "Add when the help is away" on "Childcare"
    And I choose a first and a last day and save
    Then "Childcare" shows "Help: Away" with those days, also after a reload
    And time away that is happening now reads "Away now, until" its last day
    And time away that has ended is no longer listed
    And "Bills" has no way to add time away

  Scenario: Removing time away asks first
    Given "Childcare" has time away
    When I press its remove button
    Then I am asked "Remove this time away?"
    And "Keep it" keeps it
    And "Remove" removes the time away and leaves the area as it was

  Scenario: The weekly sync shows help that is away in the next two weeks
    Given "Childcare" has time away that starts this week and no cover plan
    And "Cleaning" has time away a month from now
    When I open the weekly sync
    Then step 7 lists "Childcare" under "Help away in the next two weeks"
      with its days and "No cover plan yet"
    And "Cleaning" is not listed there

  Scenario: Yearly planning shows when the help is away
    Given "Childcare" and "Cleaning" have time away ahead
    When I open yearly planning
    Then step 3 lists both with their days
    And it says which one has no cover plan yet

  Scenario: The server keeps the rules for time away
    When time away is sent with a missing day, a made-up day, or a last day
      before the first
    Then it is refused
    And time away for an area that does not exist is refused
    And someone from another family cannot add to or remove from my areas
    And deleting an area removes its time away with it

  Scenario: Time away fits a phone
    Given an area with a long name, long help and time away
    When I open "Who owns what" on a screen 390 or 320 points wide
    Then nothing runs off the side of the page
    And the time away form fits the screen
    And every button is at least 44 points tall
